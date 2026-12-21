"use client";
import { useEffect, useState } from "react";
import { Check, Sparkles } from "lucide-react";

export function WeekWin({
  art,
  week,
  scope,
}: {
  art: string;
  week: string;
  scope: string;
}) {
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    const key = "byeolharu:week-win:" + scope;
    try {
      if (localStorage.getItem(key) === week) return;
      localStorage.setItem(key, week);
      setAnimate(true);
    } catch {
      /* Storage disabled: keep the static achievement. */
    }
  }, [scope, week]);
  return (
    <div
      className={"wk-hero wk-win" + (animate ? " wk-shine" : "")}
      style={{
        backgroundImage: `linear-gradient(90deg,#141931ef,#14193181 50%,transparent 85%),url("${art}")`,
      }}
    >
      <div>
        <Check aria-hidden="true" size={25} />
        <h3>
          이번 주 목표를
          <br />
          모두 달성했어요!
        </h3>
        <p>
          작은 실천이 모여
          <br />한 주를 빛냈어요.
        </p>
      </div>
      <Sparkles aria-hidden="true" size={26} />
    </div>
  );
}
