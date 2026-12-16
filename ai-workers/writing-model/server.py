"""Serve the fine-tuned IELTS Writing checkpoint over a loopback HTTP endpoint."""

from contextlib import nullcontext
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from unittest.mock import patch
import json
import logging
import os

MAX_BODY_BYTES = 128 * 1024


class WritingModel:
  def __init__(self, adapter, requested_device, max_input_tokens, max_new_tokens):
    import torch

    device = ("cuda" if torch.cuda.is_available() else "cpu") if requested_device == "auto" else requested_device
    if device not in ("cpu", "cuda"):
      raise ValueError("WRITING_MODEL_DEVICE must be auto, cpu, or cuda")
    if device == "cuda" and not torch.cuda.is_available():
      raise RuntimeError("WRITING_MODEL_DEVICE=cuda requires an available CUDA device")

    config = json.loads((adapter / "adapter_config.json").read_text())
    # Torch 2.6 can raise on accelerator discovery on CPU-only hosts.
    self.cpu_compat = device == "cpu" and not torch.accelerator.is_available()
    with self.accelerator_context(torch):
      from bitsandbytes.nn import Linear4bit
      from peft import PeftModel
      from transformers import AutoModelForCausalLM, AutoTokenizer

      self.tokenizer = AutoTokenizer.from_pretrained(adapter, local_files_only=True)
      base = AutoModelForCausalLM.from_pretrained(
        config["base_model_name_or_path"],
        local_files_only=True,
        device_map={"": device},
        dtype=torch.bfloat16 if device == "cuda" else torch.float32,
      )
      if device == "cpu":
        for module in base.modules():
          if isinstance(module, Linear4bit):
            module.compute_dtype = torch.float32
            module.compute_type_is_set = True

      self.model = PeftModel.from_pretrained(base, adapter, local_files_only=True).eval()

    self.torch = torch
    self.device = device
    self.max_input_tokens = max_input_tokens
    self.max_new_tokens = max_new_tokens
    self.lock = Lock()
    logging.info("Loaded Writing adapter %s on %s", adapter.name, device)

  def accelerator_context(self, torch):
    return patch.object(torch.accelerator, "current_accelerator", return_value=None) if self.cpu_compat else nullcontext()

  def grade(self, system, prompt):
    messages = [{"role": "system", "content": system}, {"role": "user", "content": prompt}]
    with self.accelerator_context(self.torch), self.torch.inference_mode():
      text = self.tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
      inputs = self.tokenizer(text, return_tensors="pt")
      input_length = inputs.input_ids.shape[1]
      if input_length > self.max_input_tokens:
        raise ValueError("Writing prompt exceeds the model input limit")

      inputs = inputs.to(self.device)
      tokens = self.model.generate(
        **inputs, max_new_tokens=self.max_new_tokens, do_sample=False, use_cache=True,
        pad_token_id=self.tokenizer.pad_token_id,
      )
      return self.tokenizer.decode(tokens[0, input_length:], skip_special_tokens=True)


class WritingHandler(BaseHTTPRequestHandler):
  def setup(self):
    super().setup()
    self.connection.settimeout(10)

  def send_json(self, status, data):
    body = json.dumps(data).encode("utf-8")
    try:
      self.send_response(status)
      self.send_header("Content-Type", "application/json")
      self.send_header("Content-Length", str(len(body)))
      self.end_headers()
      self.wfile.write(body)
    except OSError:
      logging.info("Writing client disconnected")

  def do_GET(self):
    if self.path == "/health":
      self.send_json(HTTPStatus.OK, {"ready": True})
    else:
      self.send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown endpoint"})

  def do_POST(self):
    if self.path != "/grade-writing":
      self.send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown endpoint"})
      return

    try:
      length = int(self.headers.get("Content-Length", ""))
      if not 0 < length <= MAX_BODY_BYTES:
        raise ValueError
      payload = json.loads(self.rfile.read(length))
      system = payload["system"]
      prompt = payload["prompt"]
      if not all(isinstance(value, str) and value.strip() for value in (system, prompt)):
        raise ValueError
    except (OSError, ValueError, TypeError, KeyError):
      self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid Writing request"})
      return

    model = self.server.writing_model
    if not model.lock.acquire(blocking=False):
      self.send_json(HTTPStatus.SERVICE_UNAVAILABLE, {"error": "Writing model is busy"})
      return
    try:
      result = model.grade(system, prompt)
    except ValueError as error:
      self.send_json(HTTPStatus.UNPROCESSABLE_ENTITY, {"error": str(error)})
    except Exception:
      logging.exception("Writing inference failed")
      self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": "Writing inference failed"})
    else:
      self.send_json(HTTPStatus.OK, {"text": result})
    finally:
      model.lock.release()


def main():
  logging.basicConfig(level=logging.INFO)
  max_input_tokens = int(os.getenv("WRITING_MODEL_MAX_INPUT_TOKENS", "8192"))
  max_new_tokens = int(os.getenv("WRITING_MODEL_MAX_NEW_TOKENS", "512"))
  if min(max_input_tokens, max_new_tokens) <= 0:
    raise ValueError("Writing token limits must be positive")
  adapter = os.getenv("WRITING_MODEL_ADAPTER")
  if adapter is None:
    adapter = Path(__file__).resolve().parents[3] / "training-workspace/outputs/qwen2.5-7b-ielts-lora"
  model = WritingModel(
    Path(adapter),
    os.getenv("WRITING_MODEL_DEVICE", "auto"),
    max_input_tokens,
    max_new_tokens,
  )
  port = int(os.getenv("WRITING_MODEL_PORT", "11435"))
  with ThreadingHTTPServer(("127.0.0.1", port), WritingHandler) as server:
    server.writing_model = model
    logging.info("Writing model listening on 127.0.0.1:%d", port)
    server.serve_forever()


if __name__ == "__main__":
  main()
