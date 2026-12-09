FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY clinical_mcp_server.py .

EXPOSE 8010
CMD ["python", "clinical_mcp_server.py", "--transport", "streamable-http", "--host", "0.0.0.0", "--port", "8010"]
