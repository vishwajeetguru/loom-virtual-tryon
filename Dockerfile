FROM node:22-alpine
WORKDIR /app
COPY docs docs
COPY server.mjs .
ENV HOST=0.0.0.0 PORT=3000
USER node
EXPOSE 3000
CMD ["node","server.mjs"]
