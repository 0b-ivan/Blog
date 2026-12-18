FROM alpine:3.22
RUN apk add --no-cache wireguard-tools iproute2
COPY entrypoint.sh /entrypoint.sh
RUN chmod 0755 /entrypoint.sh
ENTRYPOINT ["/entrypoint.sh"]
