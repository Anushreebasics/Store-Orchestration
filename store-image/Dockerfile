FROM node:20-alpine

WORKDIR /app

# Create a simple ecommerce store app
RUN npm init -y && \
    npm install express axios cors

COPY app.js .

EXPOSE 3000

CMD ["node", "app.js"]
