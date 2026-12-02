# Imagen oficial + script de arranque para Render. Mantener la versión alineada con el repo.
FROM hoppscotch/hoppscotch:2026.11.1

# El backend fija en 10 s el límite de las transacciones de Prisma. Con la latencia
# hasta una BD gestionada (Neon) importar una colección grande lo supera y falla con
# "team_coll/creation_failed" (P2003, FK violada). Se hace configurable (60 s por defecto).
RUN f=/dist/backend/dist/src/prisma/prisma.service.js && \
    sed -i 's/timeout: 10000,/timeout: parseInt(process.env.PRISMA_TX_TIMEOUT_MS || "60000", 10),/' "$f" && \
    grep -q PRISMA_TX_TIMEOUT_MS "$f"

COPY --chmod=755 start.sh /usr/local/bin/render-start.sh
CMD ["/usr/local/bin/render-start.sh"]
