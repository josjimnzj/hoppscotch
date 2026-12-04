# Imagen oficial + script de arranque para Render. Mantener la versión alineada con el repo.

# Frontend web compilado desde este repo por .github/workflows/build-web-overlay.yml.
# El workflow actualiza esta línea con el tag del commit compilado. Mientras apunte a la
# imagen oficial, la copia de abajo deja el frontend oficial tal cual.
FROM ghcr.io/josjimnzj/hoppscotch-web:032f85604dc8799ea18edc2c044c7cf7829a607a AS web

FROM hoppscotch/hoppscotch:2026.11.1

# El backend fija en 10 s el límite de las transacciones de Prisma. Con la latencia
# hasta una BD gestionada (Neon) importar una colección grande lo supera y falla con
# "team_coll/creation_failed" (P2003, FK violada). Se hace configurable (60 s por defecto).
RUN f=/dist/backend/dist/src/prisma/prisma.service.js && \
    sed -i 's/timeout: 10000,/timeout: parseInt(process.env.PRISMA_TX_TIMEOUT_MS || "60000", 10),/' "$f" && \
    grep -q PRISMA_TX_TIMEOUT_MS "$f"

# Sustituye el frontend web oficial por el de este repo (grupo 0 con escritura: el
# arranque reescribe estos ficheros para inyectar las variables VITE_*).
RUN rm -rf /site/selfhost-web
COPY --chown=root:0 --from=web /site/selfhost-web /site/selfhost-web
RUN chmod -R g=rwX /site/selfhost-web

# webapp-server de este repo: la app de escritorio solo vuelve a descargar el frontend
# cuando cambia la versión del bundle, y la oficial es fija (2026.11.1). Esta la
# deriva del contenido, así cada despliegue llega también al escritorio.
COPY --chmod=755 --from=web /usr/local/bin/webapp-server /usr/local/bin/webapp-server

COPY --chmod=755 start.sh /usr/local/bin/render-start.sh
CMD ["/usr/local/bin/render-start.sh"]
