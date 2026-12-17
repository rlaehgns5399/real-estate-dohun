import { styleText } from "node:util";

/**
 * 콘솔 로그 맨 앞의 `[태그]`에 색을 입힌다. 엔트리 파일에서 `import "@/utils/log-colors"`로
 * 한 번 불러오면 이후 모든 console.log/info/warn/error에 적용된다.
 *
 * styleText가 출력 스트림을 검사하므로 파이프·파일로 보내거나 NO_COLOR가 있으면 색 없이 찍힌다.
 */

/** styleText가 받는 단일 스타일 이름 (@types/node가 색 타입을 export하지 않아 여기서 뽑는다) */
type Style = Extract<Parameters<typeof styleText>[0], string>;

/** 한 번의 실행에서 같이 찍히는 태그끼리는 서로 다른 색을 고정으로 준다 */
const KNOWN: Record<string, Style> = {
  molit: "cyan",
  kb: "magenta",
  naver: "green",
  snapshot: "blue",
  토지거래허가: "yellow",
  permit: "yellow",
  publish: "cyanBright",
  "page-data": "magentaBright",
  db: "red",
};

/** 목록에 없는 태그는 이름 해시로 고른다 — 실행마다 같은 태그는 같은 색이 나온다 */
const FALLBACK: Style[] = [
  "greenBright",
  "blueBright",
  "yellowBright",
  "cyanBright",
  "magentaBright",
  "redBright",
];

function styleOf(tag: string): Style {
  // "토지거래허가 조사" / "토지거래허가 백필", "naver:login"처럼 첫 단어가 같으면 같은 색
  const key = tag.split(/[\s:]/)[0];
  // [constructor]·[toString] 같은 태그가 Object.prototype 멤버를 집어 오지 않도록 자기 키만 본다
  if (Object.hasOwn(KNOWN, key)) return KNOWN[key];
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return FALLBACK[hash % FALLBACK.length];
}

const LEADING_TAG = /^(\s*)\[([^\]\n]+)\]/;

function patch(method: "log" | "info" | "warn" | "error", stream: NodeJS.WriteStream): void {
  const original = console[method].bind(console);
  console[method] = (...args: unknown[]) => {
    const [first, ...rest] = args;
    const m = typeof first === "string" ? first.match(LEADING_TAG) : null;
    if (!m || typeof first !== "string") return original(...args);

    // styleText(["cyan", "bold"], …)처럼 배열로 넘기면 Node 22.14는 스트림 검사를 건너뛰고
    // 파이프·NO_COLOR에서도 색 코드를 넣는다. 하나씩 겹쳐 호출해야 검사가 적용된다.
    const tag = styleText(styleOf(m[2]), styleText("bold", `[${m[2]}]`, { stream }), { stream });
    original(m[1] + tag + first.slice(m[0].length), ...rest);
  };
}

patch("log", process.stdout);
patch("info", process.stdout);
patch("warn", process.stderr);
patch("error", process.stderr);

/**
 * 직전 실행 대비 변화를 " (+N)"으로 만든다. 늘면 초록, 줄면 빨강, 그대로면 빈 문자열.
 * 줄어든 쪽은 showDecrease일 때만 " (-N)"으로 찍는다.
 */
export function deltaTag(
  diff: number,
  format: (n: number) => string = String,
  { showDecrease = false } = {},
): string {
  if (diff > 0) return ` ${styleText("green", `(+${format(diff)})`)}`;
  if (diff < 0 && showDecrease) return ` ${styleText("red", `(-${format(-diff)})`)}`;
  return "";
}
