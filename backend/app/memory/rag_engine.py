"""ChromaDB Dense (Ollama bge-m3) + Okapi BM25 Sparse + RRF Hybrid Clinical RAG Engine (C13b / ATAM R1 & S4)."""
from __future__ import annotations

import hashlib
import math
import re
from collections import Counter
from typing import Any

import chromadb
import httpx
from chromadb.api.types import Documents, EmbeddingFunction, Embeddings
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models.entities import ClinicalGuideline


_ZH_STOPWORDS = frozenset(
    "的 了 是 在 我 你 他 她 它 们 有 和 与 及 或 也 都 就 还 把 被 给 让 对 向 从 到 为 以 吗 呢 吧 啊 呀 "
    "什么 怎么 如何 请问 帮我 一下 可以 能不能 是否 为什么 哪些 多少 一个 一些 平时 最近 今天 家里"
    .split()
)


def _tokenize_zh_en(text: str) -> list[str]:
    """Mixed Chinese (filtered unigram + bigram) and English/number tokenizer for BM25 & deterministic hashing."""
    text = text.lower()
    tokens: list[str] = re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)*", text)
    zh_chunks = re.findall(r"[\u4e00-\u9fa5]+", text)
    for chunk in zh_chunks:
        if len(chunk) == 1:
            if chunk not in _ZH_STOPWORDS:
                tokens.append(chunk)
        else:
            for ch in chunk:
                if ch not in _ZH_STOPWORDS:
                    tokens.append(ch)
            for i in range(len(chunk) - 1):
                bg = chunk[i : i + 2]
                if bg not in _ZH_STOPWORDS:
                    tokens.append(bg)
    return tokens


class ClinicalDeterministicEmbeddingFunction(EmbeddingFunction[Documents]):
    """Zero-network-dependency 256-dim dense feature hashing embedding (offline/CI fallback)."""

    DIM = 256

    def __init__(self):
        pass

    @staticmethod
    def name() -> str:
        return "opencha_clinical_deterministic_v1"

    def get_config(self) -> dict[str, Any]:
        return {"dim": self.DIM}

    @staticmethod
    def build_from_config(config: dict[str, Any]) -> "ClinicalDeterministicEmbeddingFunction":
        return ClinicalDeterministicEmbeddingFunction()

    def __call__(self, input: Documents) -> Embeddings:
        vectors: list[list[float]] = []
        for doc in input:
            vec = [0.0] * self.DIM
            tokens = _tokenize_zh_en(doc)
            tf = Counter(tokens)
            for tok, cnt in tf.items():
                h = int(hashlib.md5(tok.encode("utf-8")).hexdigest()[:8], 16)
                idx = h % self.DIM
                sign = 1.0 if ((h >> 8) & 1) == 0 else -1.0
                vec[idx] += sign * (1.0 + math.log(cnt))
            norm = math.sqrt(sum(v * v for v in vec)) or 1.0
            vectors.append([round(v / norm, 6) for v in vec])
        return vectors


class OllamaSemanticEmbeddingFunction(EmbeddingFunction[Documents]):
    """Production local semantic embedding via Ollama /api/embed (e.g. bge-m3 1024-dim, CPU-offloaded by default)."""

    def __init__(self, base_url: str, model: str, num_gpu: int = 0, timeout_sec: float = 60.0):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.num_gpu = num_gpu
        self.timeout_sec = timeout_sec

    @staticmethod
    def name() -> str:
        return "opencha_ollama_bge_m3_v1"

    def get_config(self) -> dict[str, Any]:
        return {"base_url": self.base_url, "model": self.model, "num_gpu": self.num_gpu}

    @staticmethod
    def build_from_config(config: dict[str, Any]) -> "OllamaSemanticEmbeddingFunction":
        return OllamaSemanticEmbeddingFunction(
            base_url=config.get("base_url", settings.embedding_base_url),
            model=config.get("model", settings.embedding_model),
            num_gpu=int(config.get("num_gpu", settings.embedding_num_gpu)),
        )

    def __call__(self, input: Documents) -> Embeddings:
        docs = [str(d) for d in input]
        if not docs:
            return []
        all_embeddings: list[list[float]] = []
        batch_size = 16
        payload_options = {"num_gpu": self.num_gpu} if self.num_gpu >= 0 else None
        is_local = ("127.0.0.1" in self.base_url) or ("localhost" in self.base_url)
        with httpx.Client(trust_env=not is_local, timeout=self.timeout_sec) as client:
            for start in range(0, len(docs), batch_size):
                batch = docs[start : start + batch_size]
                body: dict[str, Any] = {"model": self.model, "input": batch}
                if payload_options is not None:
                    body["options"] = payload_options
                resp = client.post(f"{self.base_url}/api/embed", json=body)
                resp.raise_for_status()
                data = resp.json()
                embeddings = data.get("embeddings") or []
                if len(embeddings) != len(batch):
                    raise RuntimeError(f"Ollama embed returned {len(embeddings)} vectors for {len(batch)} docs")
                all_embeddings.extend(embeddings)
        return all_embeddings


class OkapiBM25Index:
    """In-memory Okapi BM25 sparse retriever (k1=1.5, b=0.75) for exact medical entity & drug recall."""

    def __init__(self, k1: float = 1.5, b: float = 0.75):
        self.k1 = k1
        self.b = b
        self._doc_ids: list[str] = []
        self._doc_tf: list[Counter[str]] = []
        self._doc_len: list[int] = []
        self._avgdl: float = 1.0
        self._idf: dict[str, float] = {}

    def build(self, docs: list[tuple[str, str]]) -> None:
        self._doc_ids = []
        self._doc_tf = []
        self._doc_len = []
        df: Counter[str] = Counter()

        for doc_id, text in docs:
            toks = _tokenize_zh_en(text)
            tf = Counter(toks)
            self._doc_ids.append(doc_id)
            self._doc_tf.append(tf)
            self._doc_len.append(len(toks))
            for tok in tf.keys():
                df[tok] += 1

        n_docs = len(self._doc_ids)
        self._avgdl = (sum(self._doc_len) / n_docs) if n_docs else 1.0
        self._idf = {
            tok: math.log(1.0 + (n_docs - freq + 0.5) / (freq + 0.5))
            for tok, freq in df.items()
        }

    def search(self, query: str, top_k: int = 12) -> list[tuple[str, float]]:
        if not self._doc_ids:
            return []
        q_tokens = _tokenize_zh_en(query)
        if not q_tokens:
            return []

        scores: list[tuple[str, float]] = []
        for idx, doc_id in enumerate(self._doc_ids):
            tf_map = self._doc_tf[idx]
            dl = self._doc_len[idx]
            score = 0.0
            for tok in q_tokens:
                freq = tf_map.get(tok, 0)
                if freq == 0:
                    continue
                idf = self._idf.get(tok, 0.0)
                denom = freq + self.k1 * (1.0 - self.b + self.b * (dl / self._avgdl))
                score += idf * (freq * (self.k1 + 1.0)) / denom
            if score > 0.0:
                scores.append((doc_id, score))

        scores.sort(key=lambda x: x[1], reverse=True)
        return scores[:top_k]


class ClinicalGuidelineRAGEngine:
    """ChromaDB Dense (bge-m3 / deterministic) + Okapi BM25 Sparse + RRF Hybrid Retriever with Rejection Guard."""

    MIN_SCORE_THRESHOLD = 0.25
    DENSE_BGE_MIN_SIM = 0.50  # Data-calibrated semantic floor (in-domain [0.615,0.825] vs off-topic [0.281,0.437])
    BM25_RAW_MIN_SCORE = 6.0  # Raw Okapi BM25 floor for lexical-only rejection
    RRF_K = 60

    def __init__(self):
        self._embed_fn, self.embedding_backend, self._collection_name = self._init_embedding_backend()
        if settings.chroma_ephemeral:
            self._client = chromadb.EphemeralClient()
            self.backend_name = f"chromadb_ephemeral({self.embedding_backend})"
        else:
            self._client = chromadb.PersistentClient(path=settings.chroma_dir)
            self.backend_name = f"chromadb_persistent({self.embedding_backend})"

        self._collection = self._client.get_or_create_collection(
            name=self._collection_name,
            embedding_function=self._embed_fn,
            metadata={"hnsw:space": "cosine"},
        )
        self._bm25 = OkapiBM25Index()
        self._meta_cache: dict[str, dict] = {}

    def _probe_ollama_embedding(self) -> bool:
        if settings.embedding_mode == "deterministic":
            return False
        try:
            is_local = ("127.0.0.1" in settings.embedding_base_url) or ("localhost" in settings.embedding_base_url)
            with httpx.Client(trust_env=not is_local, timeout=2.0) as client:
                r = client.get(f"{settings.embedding_base_url.rstrip('/')}/api/tags")
            if r.status_code != 200:
                return False
            models = [m.get("name", "") for m in (r.json().get("models") or [])]
            target = settings.embedding_model
            return any(m == target or m.startswith(target.split(":")[0]) for m in models)
        except Exception:
            return False

    def _init_embedding_backend(self) -> tuple[EmbeddingFunction[Documents], str, str]:
        if settings.embedding_mode in ("auto", "ollama") and self._probe_ollama_embedding():
            fn = OllamaSemanticEmbeddingFunction(
                base_url=settings.embedding_base_url,
                model=settings.embedding_model,
                num_gpu=settings.embedding_num_gpu,
                timeout_sec=settings.embedding_timeout_sec,
            )
            safe_model = re.sub(r"[^a-z0-9]+", "_", settings.embedding_model.lower()).strip("_")
            device_tag = "CPU" if settings.embedding_num_gpu == 0 else "GPU"
            return fn, f"ollama:{settings.embedding_model}({device_tag})", f"clinical_guidelines_cn_{safe_model}"
        return (
            ClinicalDeterministicEmbeddingFunction(),
            "deterministic_hash_256d",
            "clinical_guidelines_cn_det256",
        )

    def _is_semantic_model(self) -> bool:
        return self.embedding_backend.startswith("ollama:")

    def rebuild_index(self, db: Session) -> int:
        rows = list(db.scalars(select(ClinicalGuideline)).all())
        self._meta_cache.clear()
        if not rows:
            return 0

        ids: list[str] = []
        docs: list[str] = []
        metas: list[dict] = []
        hashes: dict[str, str] = {}
        bm25_docs: list[tuple[str, str]] = []
        db_hash_dirty = False

        for g in rows:
            kw_text = " ".join(g.keywords or [])
            full_doc = f"{g.title}（{g.category}）关键词：{kw_text}。内容：{g.content}"
            doc_hash = hashlib.sha256(full_doc.encode("utf-8")).hexdigest()
            if getattr(g, "content_hash", None) != doc_hash:
                g.content_hash = doc_hash
                db_hash_dirty = True

            ids.append(g.code)
            docs.append(full_doc)
            hashes[g.code] = doc_hash
            bm25_docs.append((g.code, full_doc))
            metas.append(
                {
                    "code": g.code,
                    "category": g.category,
                    "title": g.title,
                    "source_org": g.source_org,
                    "content_hash": doc_hash,
                }
            )
            self._meta_cache[g.code] = {
                "code": g.code,
                "category": g.category,
                "title": g.title,
                "source_org": g.source_org,
                "keywords": g.keywords or [],
                "content": g.content,
                "content_hash": doc_hash,
            }

        if db_hash_dirty:
            try:
                db.commit()
            except Exception:
                db.rollback()

        self._bm25.build(bm25_docs)

        # Content-hash incremental diff sync: re-embed ONLY added/modified guidelines, delete removed ones
        existing_hashes: dict[str, str] = {}
        try:
            existing = self._collection.get(include=["metadatas"])
            ex_ids = existing.get("ids") or []
            ex_metas = existing.get("metadatas") or []
            for eid, emeta in zip(ex_ids, ex_metas):
                existing_hashes[str(eid)] = str((emeta or {}).get("content_hash") or "")
        except Exception:
            existing_hashes = {}

        current_id_set = set(ids)
        stale_ids = [eid for eid in existing_hashes.keys() if eid not in current_id_set]
        if stale_ids:
            try:
                self._collection.delete(ids=stale_ids)
            except Exception:
                pass

        changed_ids: list[str] = []
        changed_docs: list[str] = []
        changed_metas: list[dict] = []
        for code, doc_text, meta in zip(ids, docs, metas):
            if existing_hashes.get(code) != hashes[code]:
                changed_ids.append(code)
                changed_docs.append(doc_text)
                changed_metas.append(meta)

        if changed_ids:
            self._collection.upsert(ids=changed_ids, documents=changed_docs, metadatas=changed_metas)
        return len(ids)

    def count(self) -> int:
        try:
            return int(self._collection.count())
        except Exception:
            return len(self._meta_cache)

    def search(
        self,
        db: Session,
        query: str,
        top_k: int = 3,
        categories: list[str] | None = None,
        mode: str = "hybrid_rrf",  # hybrid_rrf | dense_only | bm25_only (supports ablation eval)
    ) -> list[dict]:
        if not self._meta_cache or self._collection.count() == 0:
            self.rebuild_index(db)

        if not query.strip() or not self._meta_cache:
            return []

        n_candidates = min(15, len(self._meta_cache))

        # 1. Dense semantic retrieval via ChromaDB (bge-m3 or deterministic fallback)
        dense_ranks: dict[str, int] = {}
        dense_sims: dict[str, float] = {}
        if mode in ("hybrid_rrf", "dense_only"):
            res = self._collection.query(query_texts=[query], n_results=n_candidates)
            cand_ids = (res.get("ids") or [[]])[0]
            cand_dists = (res.get("distances") or [[]])[0]
            for rank, (code, dist) in enumerate(zip(cand_ids, cand_dists), start=1):
                dense_ranks[code] = rank
                dense_sims[code] = max(0.0, min(1.0, 1.0 - float(dist)))

        # 2. Sparse lexical retrieval via Okapi BM25
        bm25_ranks: dict[str, int] = {}
        bm25_scores: dict[str, float] = {}
        bm25_raw_scores: dict[str, float] = {}
        if mode in ("hybrid_rrf", "bm25_only"):
            bm25_hits = self._bm25.search(query, top_k=n_candidates)
            max_bm25 = bm25_hits[0][1] if bm25_hits else 1.0
            for rank, (code, raw_sc) in enumerate(bm25_hits, start=1):
                bm25_ranks[code] = rank
                bm25_raw_scores[code] = raw_sc
                bm25_scores[code] = raw_sc / max(max_bm25, 1e-6)

        # 3. Reciprocal Rank Fusion (RRF) + Semantic Rejection Gate
        candidate_codes = set(dense_ranks.keys()) | set(bm25_ranks.keys())
        q_lower = query.lower()
        scored: list[tuple[float, float, dict]] = []

        for code in candidate_codes:
            doc = self._meta_cache.get(code)
            if not doc:
                continue

            d_sim = dense_sims.get(code, 0.0)
            b_norm = bm25_scores.get(code, 0.0)
            kw_hits = sum(1 for kw in doc["keywords"] if kw.lower() in q_lower)
            kw_boost = min(0.45, kw_hits * 0.20)
            cat_boost = 0.08 if (categories and doc["category"] in categories) else 0.0

            # RRF rank score
            rrf = 0.0
            if code in dense_ranks:
                rrf += 0.60 / (self.RRF_K + dense_ranks[code])
            if code in bm25_ranks:
                rrf += 0.40 / (self.RRF_K + bm25_ranks[code])

            if self._is_semantic_model():
                # With bge-m3: enforce semantic floor + keyword signal to reliably reject off-topic queries
                if mode == "dense_only":
                    final_score = round(min(0.99, d_sim + cat_boost * 0.5), 3)
                    if d_sim < self.DENSE_BGE_MIN_SIM:
                        continue
                elif mode == "bm25_only":
                    if bm25_raw_scores.get(code, 0.0) < self.BM25_RAW_MIN_SCORE and kw_hits == 0:
                        continue
                    final_score = round(min(0.99, b_norm * 0.65 + kw_boost), 3)
                else:
                    # Hybrid RRF confidence
                    if d_sim < self.DENSE_BGE_MIN_SIM and kw_hits == 0:
                        continue
                    final_score = round(
                        min(0.99, d_sim * 0.58 + b_norm * 0.22 + kw_boost * 0.55 + cat_boost),
                        3,
                    )
            else:
                # Deterministic fallback mode
                final_score = round(
                    min(0.99, d_sim * 0.55 + b_norm * 0.20 + kw_boost + cat_boost),
                    3,
                )

            if final_score >= self.MIN_SCORE_THRESHOLD:
                # Sort primarily by hybrid score + RRF tie-breaker
                rank_key = final_score * 0.75 + (rrf * self.RRF_K) * 0.25
                scored.append((rank_key, final_score, doc))

        scored.sort(key=lambda x: x[0], reverse=True)
        engine_label = (
            f"ChromaDB({self.embedding_backend}) + BM25 + RRF"
            if mode == "hybrid_rrf"
            else f"ChromaDB({self.embedding_backend})"
            if mode == "dense_only"
            else "Okapi BM25"
        )
        return [
            {
                "code": d["code"],
                "category": d["category"],
                "title": d["title"],
                "source_org": d["source_org"],
                "score": sc,
                "dense_sim": round(dense_sims.get(d["code"], 0.0), 3),
                "bm25_norm": round(bm25_scores.get(d["code"], 0.0), 3),
                "content": d["content"],
                "retrieval_engine": engine_label,
            }
            for _, sc, d in scored[:top_k]
        ]


rag_engine = ClinicalGuidelineRAGEngine()
