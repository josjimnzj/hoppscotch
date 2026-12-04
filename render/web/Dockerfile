# Imagen solo con los estáticos del frontend web, en la misma ruta que la imagen AIO,
# y el webapp-server de este repo (sirve el bundle a la app de escritorio con una
# versión derivada del contenido, para que el escritorio descargue cada cambio).
FROM scratch
COPY --from=fe /usr/src/app/packages/hoppscotch-selfhost-web/dist /site/selfhost-web
COPY --from=webapp_server /usr/src/app/packages/hoppscotch-selfhost-web/webapp-server/webapp-server /usr/local/bin/webapp-server
