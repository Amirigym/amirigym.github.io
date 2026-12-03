# Amiri gym server: PocketBase (database + login + files + chat) serving the app
FROM scratch
COPY server/pocketbase /pb/pocketbase
COPY server/pb_migrations /pb/pb_migrations
COPY server/pb_hooks /pb/pb_hooks
COPY server/tmp /tmp
COPY index.html manifest.json sw.js icon-180.png icon-192.png icon-512.png /pb/pb_public/
EXPOSE 8090
ENTRYPOINT ["/pb/pocketbase", "serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", "--migrationsDir=/pb/pb_migrations", "--hooksDir=/pb/pb_hooks", "--publicDir=/pb/pb_public"]
