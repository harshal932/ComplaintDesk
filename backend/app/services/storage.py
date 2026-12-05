from abc import ABC, abstractmethod
from collections.abc import Iterator
from pathlib import Path

from app.core.config import get_settings


class AudioStorageError(Exception):
    """Raised when reading or writing protected audio fails."""


class AudioStorageBackend(ABC):
    """Abstract storage interface allowing seamless transition from local disk to S3."""

    @abstractmethod
    def save(self, key: str, data: bytes, content_type: str) -> None:
        """Persist audio bytes under the given opaque storage key."""

    @abstractmethod
    def read_bytes(self, key: str) -> bytes:
        """Read entire audio payload for backend processing."""

    @abstractmethod
    def open_stream(self, key: str, chunk_size: int = 65536) -> Iterator[bytes]:
        """Stream audio bytes for authorized playback/download."""

    @abstractmethod
    def delete(self, key: str) -> None:
        """Delete an audio object if it exists."""

    @abstractmethod
    def exists(self, key: str) -> bool:
        """Return True if the key exists in storage."""


class LocalAudioStorage(AudioStorageBackend):
    """Local filesystem storage outside the public web root with path-traversal protection."""

    def __init__(self, base_dir: str) -> None:
        self.base_dir = Path(base_dir).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _resolve_key(self, key: str) -> Path:
        clean_key = key.lstrip("/\\")
        target = (self.base_dir / clean_key).resolve()
        if not target.is_relative_to(self.base_dir):
            raise AudioStorageError("Invalid storage key path.")
        return target

    def save(self, key: str, data: bytes, content_type: str) -> None:
        target = self._resolve_key(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def read_bytes(self, key: str) -> bytes:
        target = self._resolve_key(key)
        if not target.is_file():
            raise AudioStorageError("Audio object not found.")
        return target.read_bytes()

    def open_stream(self, key: str, chunk_size: int = 65536) -> Iterator[bytes]:
        target = self._resolve_key(key)
        if not target.is_file():
            raise AudioStorageError("Audio object not found.")

        def _iterator() -> Iterator[bytes]:
            with target.open("rb") as fh:
                while True:
                    chunk = fh.read(chunk_size)
                    if not chunk:
                        break
                    yield chunk

        return _iterator()

    def delete(self, key: str) -> None:
        target = self._resolve_key(key)
        if target.is_file():
            target.unlink()

    def exists(self, key: str) -> bool:
        target = self._resolve_key(key)
        return target.is_file()


class S3AudioStorage(AudioStorageBackend):
    """S3-compatible object storage backend (AWS S3, MinIO, Cloudflare R2)."""

    def __init__(
        self,
        bucket_name: str,
        region: str,
        endpoint_url: str = "",
        access_key_id: str = "",
        secret_access_key: str = "",
    ) -> None:
        import boto3

        if not bucket_name:
            raise AudioStorageError("S3_BUCKET_NAME must be configured for S3 storage.")
        self.bucket_name = bucket_name
        client_kwargs: dict[str, str] = {"region_name": region}
        if endpoint_url:
            client_kwargs["endpoint_url"] = endpoint_url
        if access_key_id and secret_access_key:
            client_kwargs["aws_access_key_id"] = access_key_id
            client_kwargs["aws_secret_access_key"] = secret_access_key
        self.client = boto3.client("s3", **client_kwargs)

    def save(self, key: str, data: bytes, content_type: str) -> None:
        self.client.put_object(
            Bucket=self.bucket_name,
            Key=key,
            Body=data,
            ContentType=content_type,
        )

    def read_bytes(self, key: str) -> bytes:
        resp = self.client.get_object(Bucket=self.bucket_name, Key=key)
        return resp["Body"].read()

    def open_stream(self, key: str, chunk_size: int = 65536) -> Iterator[bytes]:
        resp = self.client.get_object(Bucket=self.bucket_name, Key=key)
        body = resp["Body"]

        def _iterator() -> Iterator[bytes]:
            for chunk in body.iter_chunks(chunk_size=chunk_size):
                if chunk:
                    yield chunk

        return _iterator()

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket_name, Key=key)

    def exists(self, key: str) -> bool:
        try:
            self.client.head_object(Bucket=self.bucket_name, Key=key)
            return True
        except Exception:
            return False


def get_audio_storage() -> AudioStorageBackend:
    settings = get_settings()
    if settings.AUDIO_STORAGE_BACKEND == "s3":
        return S3AudioStorage(
            bucket_name=settings.S3_BUCKET_NAME,
            region=settings.S3_REGION,
            endpoint_url=settings.S3_ENDPOINT_URL,
            access_key_id=settings.S3_ACCESS_KEY_ID,
            secret_access_key=settings.S3_SECRET_ACCESS_KEY,
        )
    return LocalAudioStorage(settings.effective_local_audio_dir)
