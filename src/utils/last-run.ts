import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DRY_RUN } from "@/config/run-mode";
import { LAST_RUN_DIR } from "@/paths";

/**
 * 직전 실행 때 남긴 값 — 콘솔 로그에 "(+N)"처럼 직전 실행 대비 변화를 붙이는 데만 쓴다.
 *
 * 로컬 파일(.cache/last-run/<name>.json, gitignore)이라 비교 기준은 "이 머신의 직전 실행"이다.
 * 처음 실행이거나 파일이 깨졌으면 null — 호출부는 이때 변화 표시를 생략한다.
 */
export async function loadLastRun<T>(name: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(join(LAST_RUN_DIR, `${name}.json`), "utf-8")) as T;
  } catch {
    return null;
  }
}

/**
 * 수집이 끝까지 성공했을 때만 부른다. 중간에 실패하면 직전 값이 그대로 남아야 다음 비교가 맞다.
 * dry-run에서는 쓰지 않는다 — 다음 실제 실행이 직전 "실제" 실행과 비교해야 하므로.
 */
export async function saveLastRun(name: string, value: unknown): Promise<void> {
  if (DRY_RUN) return;
  await mkdir(LAST_RUN_DIR, { recursive: true });
  await writeFile(join(LAST_RUN_DIR, `${name}.json`), `${JSON.stringify(value, null, 2)}\n`);
}
