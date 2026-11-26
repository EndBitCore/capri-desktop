"""Local Qwen3-TTS worker. Audio and transcripts stay on this computer."""
import json
import os
import sys
import traceback

os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
model = None

def load_model():
    global model
    if model is None:
        import torch
        from qwen_tts import Qwen3TTSModel
        torch.set_num_threads(2)
        model = Qwen3TTSModel.from_pretrained(
            "Qwen/Qwen3-TTS-12Hz-0.6B-Base",
            device_map="cpu", dtype=torch.float32, attn_implementation="eager"
        )
    return model

for line in sys.stdin:
    request = None
    try:
        request = json.loads(line)
        engine = load_model()
        if request.get("op") != "prepare":
            import soundfile as sf
            transcript = request.get("reference_text", "").strip()
            waves, rate = engine.generate_voice_clone(
                text=request["text"],
                language="Russian" if request.get("lang") == "ru" else "English",
                ref_audio=request["reference"], ref_text=transcript or None,
                x_vector_only_mode=not bool(transcript), max_new_tokens=2048,
            )
            sf.write(request["output"], waves[0], rate, subtype="PCM_16")
        result = {"id": request["id"], "ok": True}
    except Exception as error:
        traceback.print_exc(file=sys.stderr)
        result = {"id": request.get("id") if request else None, "ok": False, "error": str(error)}
    print("CAPRI_VOICE_RESULT:" + json.dumps(result, ensure_ascii=False), flush=True)
