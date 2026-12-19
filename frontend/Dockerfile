FROM nginxinc/nginx-unprivileged:alpine

USER root
RUN apk upgrade --no-cache
USER 101

COPY --chown=101:101 default.conf /etc/nginx/conf.d/default.conf
COPY --chown=101:101 index.html style.css app.js /usr/share/nginx/html/

EXPOSE 8080
