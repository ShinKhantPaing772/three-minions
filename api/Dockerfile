FROM python:3.12-slim
WORKDIR /app
COPY api/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api/ /app/
COPY data/seed/ /data/seed/
# The word list for the comment filter (app/services/wordfilter.py). The API won't start without it.
COPY data/team/profanity_en.json /data/team/profanity_en.json
# load_seed.py finds the seed at ../data/seed relative to api/; mirror that layout
RUN mkdir -p /srv && ln -s /app /srv/api && ln -s /data /srv/data
WORKDIR /srv/api
CMD ["sh", "-c", "python -m scripts.load_seed --if-empty && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --forwarded-allow-ips=${FORWARDED_ALLOW_IPS:-127.0.0.1}"]
