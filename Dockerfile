FROM python:3.13-slim

WORKDIR /app

# Utilisateur non privilégié par défaut (UID/GID 1000, ajustable via PUID/PGID au démarrage)
RUN useradd --create-home --uid 1000 genealogie \
    && mkdir -p /app/donnees/modifs /app/cartes /app/scripts \
    && chown -R genealogie:genealogie /app

COPY --chown=genealogie:genealogie maquettes ./maquettes
COPY --chown=genealogie:genealogie exemple ./exemple
COPY --chmod=755 scripts/docker-entrypoint.sh /app/scripts/docker-entrypoint.sh

ENV PYTHONUNBUFFERED=1 \
    GENEALOGIE_ECOUTE=0.0.0.0 \
    GENEALOGIE_DONNEES=/app/donnees \
    GENEALOGIE_MODIFS=/app/donnees/modifs \
    GENEALOGIE_CARTES=/app/cartes \
    PUID=1000 \
    PGID=1000

EXPOSE 4180

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:4180/api/sante', timeout=3)" || exit 1

ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
CMD ["python3", "-I", "-B", "maquettes/serveur.py", "4180"]
