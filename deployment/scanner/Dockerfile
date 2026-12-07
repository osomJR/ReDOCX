# Build context / Railway Root Directory: /deployment/scanner
ARG CLAMAV_VERSION=1.4.7
FROM clamav/clamav:${CLAMAV_VERSION}-debian
USER root
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /opt/redocx-scanner/seed && cp -a /var/lib/clamav/. /opt/redocx-scanner/seed/
COPY scanner_gateway.py /opt/redocx-scanner/scanner_gateway.py
COPY start.sh /opt/redocx-scanner/start.sh
RUN chmod 755 /opt/redocx-scanner/start.sh
EXPOSE 8080
ENTRYPOINT ["/opt/redocx-scanner/start.sh"]
