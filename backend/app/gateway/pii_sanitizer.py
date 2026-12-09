"""Two-Tier Local PII Privacy Sanitizer: Layer 1 Precision Regex + Layer 2 Chinese Contextual NER + Clinical Whitelist Guard (C06 / UC_08 / QA_04 / P1-3)."""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field


@dataclass
class SanitizeResult:
    sanitized_text: str
    mapping: dict[str, str] = field(default_factory=dict)  # placeholder -> original (request-scoped RAM only)
    entities: list[str] = field(default_factory=list)
    masked_count: int = 0
    latency_ms: int = 0
    fail_closed_triggered: bool = False


# Top Chinese surnames used to gate Layer-2 contextual NER person extraction
_CHINESE_SURNAMES = (
    "王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾萧田董袁潘于蒋蔡"
    "余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦傅方白邹孟熊秦邱江尹薛闫段雷侯"
    "龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤温康施文牛樊葛邢安齐易乔伍庞颜倪庄聂章鲁"
    "岳翟殷詹申欧耿关兰焦俞左柳甘祝包宁尚符舒阮柯纪梅童凌毕单季裴霍涂成苗谷盛曲翁冉骆"
)

# Clinical Whitelist Guard: prevents Layer-2 NER from ever masking drugs, diseases, symptoms, or roles
# (e.g., surname '高' in '高血压/高血糖/高血脂', '白' in '白细胞/白蛋白', '林' in '格列美脲/阿司匹林')
_CLINICAL_WHITELIST: frozenset[str] = frozenset(
    {
        "高血压", "高血糖", "高血脂", "高尿酸", "高钾血", "高密度", "低血糖", "低血压", "低密度",
        "糖尿病", "冠心病", "痛风", "失眠", "头晕", "头痛", "胸痛", "胸闷", "心悸", "心慌",
        "呼吸困", "大汗", "黑便", "偏瘫", "水肿", "乏力", "咳嗽", "发热", "恶心", "呕吐",
        "白细胞", "白蛋白", "红细胞", "血小板", "血肌酐", "血尿酸", "糖化血", "空腹血",
        "收缩压", "舒张压", "静息心", "心率", "血压", "血糖", "血脂", "血钾", "肌酐", "睡眠",
        "二甲双", "氨氯地", "缬沙坦", "氯沙坦", "厄贝沙", "布洛芬", "阿司匹", "阿托伐", "瑞舒伐",
        "美托洛", "硝苯地", "格列美", "达格列", "恩格列", "司美格", "胰岛素", "利尿剂", "降压药",
        "降糖药", "止痛药", "感冒药", "中药", "西药", "处方药", "西柚汁", "葡萄柚",
        "主治医", "副主任", "主任医", "管床医", "专科医", "家庭医", "临床药", "营养师",
        "心内科", "内分泌", "肾内科", "呼吸科", "神经科", "消化科", "急诊科", "全科",
        "正常", "异常", "偏高", "偏低", "达标", "不达标", "稳定", "波动", "加重", "缓解",
        "今天", "昨天", "明天", "最近", "目前", "现在", "平时", "每天", "早晨", "晚上",
        "自己", "本人", "患者", "病人", "医生", "医师", "大夫", "护士", "家属", "老伴",
    }
)

_CLINICAL_SUBSTRINGS = (
    "血压", "血糖", "血脂", "尿酸", "蛋白", "细胞", "肌酐", "心率", "睡眠", "头晕", "头痛",
    "胸痛", "胸闷", "糖尿", "冠心", "肾病", "肾衰", "肺", "肝", "胃", "肠", "药", "片", "胶囊",
    "针", "剂", "医院", "门诊", "病区", "科室", "内科", "外科", "科", "症状", "指标", "报告",
    "体检", "数据", "趋势", "饮食", "运动", "监测", "复查", "检查", "治疗", "诊断", "处方",
)


def _is_valid_person_candidate(candidate: str) -> bool:
    """Return True iff candidate looks like a real Chinese person name and passes the Clinical Whitelist Guard."""
    c = candidate.strip()
    if not (2 <= len(c) <= 3):
        return False
    if c[0] not in _CHINESE_SURNAMES:
        return False
    if c in _CLINICAL_WHITELIST:
        return False
    if any(sub in c for sub in _CLINICAL_SUBSTRINGS):
        return False
    return True


class PIISanitizer:
    """Two-tier PII engine (Regex + Contextual NER + Clinical Whitelist) with Fail-Closed guarantee."""

    # Layer 1: Precision structured PII regexes
    _ID_CARD_RE = re.compile(r"(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)")
    _PHONE_RE = re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)")
    _LANDLINE_RE = re.compile(r"(?<!\d)0\d{2,3}-\d{7,8}(?!\d)")
    _EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
    _MED_CARD_RE = re.compile(r"(?<![A-Za-z0-9])(?:YB|MR|EHR|CARD)[- ]?\d{6,12}(?![A-Za-z0-9])", re.IGNORECASE)
    _ADMISSION_NO_RE = re.compile(r"(?:住院号|病历号|就诊卡号|门诊号)[是为：:\s]*([A-Za-z0-9\-]{6,16})")
    _NAME_INTRO_RE = re.compile(r"(?:我叫|患者(?:姓名)?[是为：:]|本人(?:叫|是))([\u4e00-\u9fa5]{2,4})")
    _ADDRESS_RE = re.compile(
        r"[\u4e00-\u9fa5]{2,8}(?:省|市|区|县)[\u4e00-\u9fa5]{1,12}(?:路|街|大道|巷|小区|苑|号院)[\u4e00-\u9fa5\d\-号栋单元室]{0,16}"
    )

    # Layer 2: Chinese contextual NER patterns (gated by surname list + Clinical Whitelist Guard)
    _RELATIVE_NAME_RE = re.compile(
        r"(?:老伴|妻子|丈夫|爱人|儿子|女儿|父亲|母亲|爸爸|妈妈|家属|紧急联系人|联系人|陪同人)(?:叫|是|为|：|:|\s)*(["
        + _CHINESE_SURNAMES
        + r"][\u4e00-\u9fa5]{1,2})"
    )
    _DOCTOR_AFTER_TITLE_RE = re.compile(
        r"(?:主治医师|主治医生|管床医生|经治医生|接诊医生|主任医师|副主任医师|医生|医师|大夫)(?:叫|是|为|：|:|\s)*(["
        + _CHINESE_SURNAMES
        + r"][\u4e00-\u9fa5]{1,2})"
    )
    _DOCTOR_BEFORE_TITLE_RE = re.compile(
        r"(?<![\u4e00-\u9fa5])([" + _CHINESE_SURNAMES + r"][\u4e00-\u9fa5]{1,2})(?:主任医师|副主任医师|主治医师|主任|医生|医师|大夫|教授)"
    )
    _HONORIFIC_PERSON_RE = re.compile(
        r"(?<![\u4e00-\u9fa5])([" + _CHINESE_SURNAMES + r"][\u4e00-\u9fa5]{1,2})(?:先生|女士|阿姨|大爷|奶奶|爷爷|同志)"
    )
    _HOSPITAL_ORG_RE = re.compile(
        r"(?:(?:北京|上海|天津|重庆|武汉|广州|深圳|成都|杭州|南京|西安|长沙|郑州|合肥|济南|青岛|苏州|宁波|厦门|沈阳|大连|哈尔滨|长春|昆明|贵阳|南宁|福州|南昌|太原|石家庄|兰州|海口|银川|西宁|拉萨|乌鲁木齐|呼和浩特|[^\s，。；、：:！？在去到从说给找让把和与了是有看复周天下上我你他她它请问挂什\d\[\]]{2,3}(?:省|市|区|县)))?"
        r"(?:[^\s，。；、：:！？在去到从说给找让把和与了是有看复周天下上我你他她它请问挂什大小好近\d\[\]]{0,5})"
        r"(?:人民医院|中心医院|第一医院|第二医院|第三医院|中医院|协和医院|同济医院|附属医院|妇幼保健院|社区卫生服务中心|卫生院|肿瘤医院|口腔医院|眼科医院|医院)"
        r"(?:心内科|心血管内科|心血管科|内分泌科|肾内科|呼吸内科|呼吸科|神经内科|消化内科|急诊科|全科医学科|老年病科|心外科|骨科|肿瘤科|高血压门诊|糖尿病门诊|发热门诊|特需门诊|门诊|住院部|病区|院区)?"
    )

    def sanitize(self, text: str, known_names: list[str] | None = None) -> SanitizeResult:
        t0 = time.perf_counter()
        mapping: dict[str, str] = {}
        entities: list[str] = []
        counters: dict[str, int] = {}

        def _register(entity_type: str, original: str) -> str:
            for k, v in mapping.items():
                if v == original:
                    return k
            counters[entity_type] = counters.get(entity_type, 0) + 1
            placeholder = f"[{entity_type}_{counters[entity_type]}]"
            mapping[placeholder] = original
            if entity_type not in entities:
                entities.append(entity_type)
            return placeholder

        try:
            result = text

            # === Layer 1: Precision Structured & Explicit PII ===
            # 1. Known patient names from local EHR dictionary
            for name in sorted(set(known_names or []), key=len, reverse=True):
                if name and len(name) >= 2 and name in result:
                    ph = _register("PATIENT_NAME", name)
                    result = result.replace(name, ph)

            # 2. Explicit self-introduced Chinese names
            def _sub_intro_name(m: re.Match) -> str:
                full = m.group(0)
                name = m.group(1)
                if name in _CLINICAL_WHITELIST:
                    return full
                ph = _register("PATIENT_NAME", name)
                return full.replace(name, ph)

            result = self._NAME_INTRO_RE.sub(_sub_intro_name, result)

            # 3. 18-digit Chinese ID card
            result = self._ID_CARD_RE.sub(lambda m: _register("ID_CARD", m.group(0)), result)

            # 4. Mobile & landline phones
            result = self._PHONE_RE.sub(lambda m: _register("PHONE", m.group(0)), result)
            result = self._LANDLINE_RE.sub(lambda m: _register("PHONE", m.group(0)), result)

            # 5. Medical / EHR / admission card numbers
            result = self._MED_CARD_RE.sub(lambda m: _register("MEDICAL_CARD", m.group(0)), result)

            def _sub_admission_no(m: re.Match) -> str:
                full = m.group(0)
                code = m.group(1)
                ph = _register("MEDICAL_CARD", code)
                return full.replace(code, ph)

            result = self._ADMISSION_NO_RE.sub(_sub_admission_no, result)

            # 6. Email
            result = self._EMAIL_RE.sub(lambda m: _register("EMAIL", m.group(0)), result)

            # 7. Detailed street addresses (mitigates ATAM Risk R2)
            result = self._ADDRESS_RE.sub(lambda m: _register("ADDRESS", m.group(0)), result)

            # === Layer 2: Contextual NER with Clinical Whitelist Guard ===
            # 8. Relative / doctor / honorific names first (breaks contiguous runs before org matching)
            def _sub_ner_group(entity_type: str):
                def _inner(m: re.Match) -> str:
                    full = m.group(0)
                    cand = m.group(1)
                    if not _is_valid_person_candidate(cand):
                        return full
                    ph = _register(entity_type, cand)
                    return full.replace(cand, ph, 1)
                return _inner

            result = self._RELATIVE_NAME_RE.sub(_sub_ner_group("RELATIVE_NAME"), result)
            result = self._DOCTOR_AFTER_TITLE_RE.sub(_sub_ner_group("DOCTOR_NAME"), result)
            result = self._DOCTOR_BEFORE_TITLE_RE.sub(_sub_ner_group("DOCTOR_NAME"), result)
            result = self._HONORIFIC_PERSON_RE.sub(_sub_ner_group("PERSON_NAME"), result)

            # 9. Hospital & department institutional names (skip generic non-identifying mentions)
            _GENERIC_HOSPITALS = frozenset(
                {"医院", "社区医院", "专科医院", "三甲医院", "二甲医院", "公立医院", "私立医院", "综合医院", "附近医院", "当地医院", "医院门诊"}
            )

            def _sub_hospital(m: re.Match) -> str:
                matched = m.group(0)
                if matched in _GENERIC_HOSPITALS or any(matched.startswith(g) for g in ("三甲医院", "二甲医院", "社区医院", "专科医院", "公立医院", "综合医院")):
                    return matched
                return _register("HOSPITAL_ORG", matched)

            result = self._HOSPITAL_ORG_RE.sub(_sub_hospital, result)

            latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
            return SanitizeResult(
                sanitized_text=result,
                mapping=mapping,
                entities=entities,
                masked_count=len(mapping),
                latency_ms=latency_ms,
                fail_closed_triggered=False,
            )
        except Exception:
            # Fail-Closed principle (UC_08 Alt Flow A1 / ATAM NR4)
            latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
            return SanitizeResult(
                sanitized_text="[PRIVACY_BLOCKED_FAIL_CLOSED]",
                mapping={},
                entities=["FAIL_CLOSED"],
                masked_count=0,
                latency_ms=latency_ms,
                fail_closed_triggered=True,
            )

    def restore_safe_salutation(self, response_text: str, mapping: dict[str, str]) -> str:
        """Selectively restore ONLY PATIENT_NAME inside trusted boundary; never restore ID/PHONE/RELATIVE/DOCTOR/HOSPITAL."""
        out = response_text
        for placeholder, original in mapping.items():
            if placeholder.startswith("[PATIENT_NAME_"):
                out = out.replace(placeholder, original)
        return out


pii_sanitizer = PIISanitizer()
