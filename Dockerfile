FROM debian:bookworm-slim AS cover-fonts
RUN apt-get update \
  && apt-get install -y --no-install-recommends fonts-dejavu-core fonts-noto-cjk \
  && rm -rf /var/lib/apt/lists/*

# Build stage uses the same Node major and libc (glibc, Debian 13) as the
# distroless runtime below. Keep both in sync: node_modules built on another
# major or on musl break as soon as a native addon is added.
FROM node:26-trixie-slim AS app-deps

COPY --from=cover-fonts /usr/share/fonts/truetype/dejavu /usr/share/fonts/truetype/dejavu
COPY --from=cover-fonts /usr/share/fonts/opentype/noto /usr/share/fonts/opentype/noto

WORKDIR /app

COPY package.json package-lock.json* VERSION RELEASE_NAME ./
RUN if [ -f package-lock.json ]; then \
			npm ci --omit=dev --no-audit --no-fund; \
		else \
			npm install --omit=dev --no-audit --no-fund; \
		fi

# Browser-only dependencies (force-graph, mermaid, …) and the EPUB/cover
# renderers are pinned in package.json/package-lock.json and installed by the
# npm ci above, so visitors load them from blog.obivan.org instead of CDNs.

# Fail the image build if the WASM renderer cannot initialize *and* render
# actual text. resvg-wasm cannot read fontDirs from Node like the native
# resvg build; fonts must be passed as byte buffers.
RUN node -e "const fs=require('fs'),path=require('path'),r=require('@resvg/resvg-wasm');(async()=>{const entry=require.resolve('@resvg/resvg-wasm');await r.initWasm(fs.readFileSync(path.join(path.dirname(entry),'index_bg.wasm')));const fonts=['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf','/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'].map(p=>new Uint8Array(fs.readFileSync(p)));const opts={font:{fontBuffers:fonts,defaultFontFamily:'DejaVu Sans',sansSerifFamily:'DejaVu Sans',monospaceFamily:'DejaVu Sans Mono'}};const blank=new r.Resvg('<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"320\" height=\"96\"></svg>',opts).render().asPng();const text=new r.Resvg('<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"320\" height=\"96\"><text x=\"8\" y=\"52\" font-family=\"sans-serif\" font-size=\"38\">Kernel Notes パクパク</text></svg>',opts).render().asPng();if(Buffer.compare(Buffer.from(blank),Buffer.from(text))===0)throw new Error('WASM cover renderer produced no text')})().catch(e=>{console.error(e);process.exit(1)})"

ARG BUILD_VERSION
RUN FILE_VERSION="$(tr -d '[:space:]' < VERSION)" && \
		VERSION="${BUILD_VERSION:-$FILE_VERSION}" && \
		RELEASE_NAME="$(tr -d '\r\n' < RELEASE_NAME)" && \
		RELEASE_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" && \
		printf '{"version":"%s","name":"%s","release":"%s"}\n' "$VERSION" "$RELEASE_NAME" "$RELEASE_DATE" > /app/build-info.json

# Software-only static files. Article content (posts, covers, article images,
# snippets, history, archive) is deliberately NOT part of this image: it is
# delivered by the kernel-notes-content artifact so the same blog image can run
# in staging and production. The empty mount points keep the image runnable
# on its own.
FROM debian:bookworm-slim AS app-static
WORKDIR /static
COPY assets ./assets
RUN rm -rf assets/posts assets/covers assets/css/article-covers.css \
  && mkdir -p assets/posts assets/covers posts snippets \
  && : > assets/css/article-covers.css

FROM gcr.io/distroless/nodejs22-debian13:nonroot

WORKDIR /app

COPY --from=app-deps /app/node_modules ./node_modules
COPY --from=app-deps /app/build-info.json ./build-info.json
COPY --from=cover-fonts /usr/share/fonts/truetype/dejavu /usr/share/fonts/truetype/dejavu
COPY --from=cover-fonts /usr/share/fonts/opentype/noto /usr/share/fonts/opentype/noto
COPY index.html about.html grep.html sources.html status.html analytics.html impressum.html datenschutz.html script.js ./
COPY styles.css image-viewer.css ./
COPY --from=app-static /static/assets ./assets
COPY --from=app-static /static/posts ./posts
COPY --from=app-static /static/snippets ./snippets
COPY config ./config
COPY lib ./lib
COPY app.js server.js enhanced-server.js privacy-server.js seo-server.js staging-server.js analytics-server.js ./

# Archive and post history are content too; they are mounted at runtime.
COPY --from=app-static /static/posts /content/archive
COPY --from=app-static /static/posts /content/post-history

ENV ARCHIVE_DIR=/content/archive
ENV POST_HISTORY_DIR=/content/post-history
ENV SEARCH_SERVICE_URL=http://search:8090/search
ENV PDF_SERVICE_URL=http://pdf:8092

EXPOSE 8080
CMD ["app.js"]
