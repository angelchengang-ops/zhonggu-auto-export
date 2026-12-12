FROM python:3.12-slim
RUN pip install --no-cache-dir 'psycopg[binary]==3.2.13' && useradd --uid 17761 --no-create-home crm_gateway
WORKDIR /opt/crm
COPY inquiry_search.py storage.py gateway.py migrate.py schema.sql ./
USER crm_gateway
CMD ["python", "gateway.py"]
