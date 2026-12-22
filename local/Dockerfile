FROM python:3.12-slim
WORKDIR /app
COPY local/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY local /app
COPY dist /app/web
ENV PYTHONUNBUFFERED=1
EXPOSE 8080
CMD ["python","server.py"]
