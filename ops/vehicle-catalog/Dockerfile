FROM python:3.12-slim
RUN pip install --no-cache-dir 'psycopg[binary]==3.2.13' && useradd -u 17772 -M vehicle_api
WORKDIR /srv/vehicles
COPY gateway.py intake.py ./
USER vehicle_api
CMD ["python", "-B", "gateway.py"]
