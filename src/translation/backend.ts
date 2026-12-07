import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { TranslationEvent, TranslationRun, TranslationJob } from "../core/types";
import type { TranslationOptions } from "./manager";
import { runTool } from "./tools";
import { testConnection, validateApi } from "./api";
import { bundledTranslationBridge } from "../bundled-assets";

export function startTranslation(options: TranslationOptions, job: TranslationJob,
  emit: (event: TranslationEvent) => void): TranslationRun {
  const controller = new AbortController();
  const done = (async () => {
    try {
      const api = validateApi(options.api);
      const python = options.pythonPath || join(job.toolDir, "venv/bin/python");
      if (!isAbsolute(python)) throw new Error("请填写翻译环境中 Python 的绝对路径。");
      try { await access(python, constants.X_OK); }
      catch { throw new Error("找不到可执行的 Python。请按 README 准备翻译环境，再在设置中填写 Python 路径。"); }
      emit({ type: "status", text: "正在验证模型 API…" });
      await testConnection(api, controller.signal);
      const bridge = bundledTranslationBridge();
      let finished = false, failure = "";
      await runTool(python, ["-I", "-B", "-u", "-c", bridge], job.outputDir, process.env,
        controller.signal, {
          input: JSON.stringify({ jobPath: join(job.outputDir, "job.json"), api }), secret: api.apiKey,
          line: (line) => {
            if (!line.startsWith("PAPER_LENS_EVENT ")) return;
            let event: TranslationEvent;
            try { event = JSON.parse(line.slice("PAPER_LENS_EVENT ".length)); }
            catch { failure = "翻译引擎返回了无效的进度数据"; return; }
            if (!event || typeof event !== "object") { failure = "翻译引擎返回了无效事件"; return; }
            if (event.type === "done") finished = true;
            else if (event.type === "error") failure = event.text;
            else if (event.type === "status" || event.type === "progress") emit(event);
          },
        }).catch((error) => { throw new Error(failure || String(error)); });
      if (failure || !finished) throw new Error(failure || "翻译引擎结束，但未返回完整 PDF");
      emit({ type: "done" });
    } catch (error) {
      if (!controller.signal.aborted) emit({ type: "error", text: String(error) });
    }
  })();
  return { done, cancel: () => controller.abort() };
}
