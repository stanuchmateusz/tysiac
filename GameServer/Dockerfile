# syntax=docker/dockerfile:1
FROM rust:1-slim-bookworm AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY src ./src
# The cache mounts keep compiled dependencies between builds.
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/target \
    cargo build --release --locked --bin tysiac-server && cp target/release/tysiac-server /tysiac-server

FROM gcr.io/distroless/cc-debian12
COPY --from=build /tysiac-server /tysiac-server
ENV BIND_ADDR=0.0.0.0:5000
EXPOSE 5000
ENTRYPOINT ["/tysiac-server"]
