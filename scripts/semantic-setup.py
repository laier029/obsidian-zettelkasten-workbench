"""Provision the offline multilingual E5 worker. Run once: python3 scripts/semantic-setup.py"""
import hashlib
from pathlib import Path
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parents[1] / '.local' / 'semantic'
REVISION = '761b726dd34fb83930e26aab4e9ac3899aa1fa78'
FILES = {
    'onnx/model_quantized.onnx': 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193',
    'tokenizer.json': '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39',
}


def sha256(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def main():
    if sys.version_info < (3, 11):
        raise SystemExit('需要 Python 3.11 或更高版本。')
    model_dir = ROOT / 'model'
    model_dir.mkdir(parents=True, exist_ok=True)
    python = ROOT / 'venv' / 'bin' / 'python'
    if not python.exists():
        venv.create(ROOT / 'venv', with_pip=True)
    subprocess.run([str(python), '-m', 'pip', 'install', '--only-binary=:all:',
                    'onnxruntime==1.23.2', 'tokenizers==0.22.1', 'numpy==2.2.6'], check=True)
    for name, digest in FILES.items():
        final = model_dir / Path(name).name
        if final.exists() and sha256(final) == digest:
            continue
        temporary = final.with_suffix('.download')
        url = f'https://huggingface.co/Xenova/multilingual-e5-small/resolve/{REVISION}/{name}'
        subprocess.run(['curl', '--fail', '--location', '--retry', '2', '--output', str(temporary), url], check=True)
        if sha256(temporary) != digest:
            raise SystemExit(f'校验失败：{name}')
        temporary.replace(final)
    print('本地 multilingual-e5-small 已就绪。')


if __name__ == '__main__':
    main()
