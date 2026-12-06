import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "./ui/button";

export type TourState = {
  index: number;
  origin: "first-entry" | "help" | "settings";
};

type Step = {
  title: string;
  body: string;
  anchor?: string;
  placement?: "right" | "left" | "bottom" | "top";
};

export const tourSteps: Step[] = [
  {
    title: "花一分钟认识知海",
    body: "从选方向、找供应商到跟进订单，你会在同一个项目里工作。先认清三个地方：左边找入口，中间做事，右边找 AI。",
  },
  {
    title: "从工作概览找到今天要做的事",
    body: "工作概览告诉你下一步。到「市场与选品」定方向，到「供应商与发现」准备询价，到「客户与发现」跟进买家，最后在「订单追踪」看进度。",
    anchor: '[data-tour="nav"]',
    placement: "right",
  },
  {
    title: "中间是你正在做的任务",
    body: "这里会显示当前产品、要填写的资料和下一步按钮。先核对对象，再确认资料。缺少的价格、日期或凭证可以留待核验。",
    anchor: '[data-tour="main-task"]',
    placement: "right",
  },
  {
    title: "右边的助手跟着当前任务走",
    body: "起步时，规划师陪你整理条件。完成起步后，可以问总管「今天先做什么」，也可以让业务员帮你准备询价。",
    anchor: '[data-tour="copilot-panel"]',
    placement: "left",
  },
  {
    title: "按事情选一位 AI 同事",
    body: "规划师帮你选方向，运营准备获客，业务员跟进供应商、客户和报价，总管看进度。客服、法务和财务可协助复核。起步阶段先用规划师。",
    anchor: '[data-tour="ai-toggle"]',
    placement: "bottom",
  },
  {
    title: "在设置里找回进度和教程",
    body: "在设置里可以恢复项目、继续新手起步，或重看这份指引。以后点顶栏的帮助，也能找到它。",
    anchor: '[data-tour="settings"]',
    placement: "right",
  },
  {
    title: "四步做出你的起步方案",
    body: "先确认预算、时间和资源，再选市场、选品类，最后生成方向方案。资料没确认时，步骤会等你补齐。",
    anchor: '[data-tour="onboarding-progress"]',
    placement: "bottom",
  },
  {
    title: "和同一位规划师继续聊",
    body: "可以先说「我有三万元预算，平时兼职，没有供应链」。规划师会整理候选条件，你核对后才生效。已有资料也可以手动改。",
    anchor: '[data-tour="planner-compose"]',
    placement: "left",
  },
  {
    title: "准备好，开始第一步",
    body: "现在说说你的预算、时间和资源。信息不全也能开始；想调整个人条件时，可以从设置继续起步。",
  },
];

const CARD_WIDTH = 340;
const GAP = 14;

export function WorkspaceTour({
  tour,
  onIndex,
  onClose,
  onFinish,
}: {
  tour: TourState;
  onIndex: (index: number) => void;
  onClose: () => void;
  onFinish: () => void;
}) {
  const step = tourSteps[tour.index];
  const card = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const lastIndex = tour.index === tourSteps.length - 1;

  useLayoutEffect(() => {
    const anchor = step.anchor
      ? document.querySelector(step.anchor as string)
      : null;
    const update = () => {
      if (!anchor || !(anchor instanceof HTMLElement)) {
        setRect(null);
        return;
      }
      const r = anchor.getBoundingClientRect();
      if (!r.width || !r.height) {
        setRect(null);
        return;
      }
      if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth)
        anchor.scrollIntoView({ block: "nearest", inline: "nearest" });
      const next = anchor.getBoundingClientRect();
      setRect(next);
    };
    update();
    const raf = requestAnimationFrame(update);
    const observer =
      anchor instanceof HTMLElement ? new ResizeObserver(update) : null;
    if (anchor instanceof HTMLElement) observer?.observe(anchor);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [step.anchor, tour.index]);

  useEffect(() => {
    card.current?.focus();
  }, [tour.index]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !card.current) return;
      const nodes = Array.from(
        card.current.querySelectorAll<HTMLElement>(
          "button:not([disabled]), [href], [tabindex]:not([tabindex='-1'])",
        ),
      );
      if (!nodes.length) return;
      const first = nodes[0],
        last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const blockers = rect
    ? [
        { top: 0, left: 0, width: innerWidth, height: Math.max(0, rect.top) },
        {
          top: rect.bottom,
          left: 0,
          width: innerWidth,
          height: Math.max(0, innerHeight - rect.bottom),
        },
        {
          top: rect.top,
          left: 0,
          width: Math.max(0, rect.left),
          height: rect.height,
        },
        {
          top: rect.top,
          left: rect.right,
          width: Math.max(0, innerWidth - rect.right),
          height: rect.height,
        },
      ]
    : [{ top: 0, left: 0, width: innerWidth, height: innerHeight }];

  const cardStyle = (() => {
    if (!rect)
      return {
        left: "50%",
        top: "50%",
        transform: "translate(-50%, -50%)",
        width: CARD_WIDTH,
      };
    let left = rect.right + GAP;
    let top = rect.top;
    if (step.placement === "left") left = rect.left - CARD_WIDTH - GAP;
    if (step.placement === "bottom")
      left = rect.left + rect.width / 2 - CARD_WIDTH / 2;
    if (step.placement === "top")
      left = rect.left + rect.width / 2 - CARD_WIDTH / 2;
    if (step.placement === "bottom") top = rect.bottom + GAP;
    if (step.placement === "top") top = rect.top - 210 - GAP;
    if (left + CARD_WIDTH > innerWidth - 12) left = rect.left - CARD_WIDTH - GAP;
    left = Math.max(12, Math.min(left, innerWidth - CARD_WIDTH - 12));
    top = Math.max(12, Math.min(top, innerHeight - 220));
    return { left, top, width: CARD_WIDTH };
  })();

  return createPortal(
    <div className="tour-root">
      {blockers.map((style, index) => (
        <div className="tour-blocker" key={index} style={{ position: "fixed", ...style }} />
      ))}
      {rect && (
        <div
          className="tour-spot"
          style={{
            position: "fixed",
            left: rect.left - 4,
            top: rect.top - 4,
            width: rect.width + 8,
            height: rect.height + 8,
          }}
        />
      )}
      <div
        className="tour-card"
        role="dialog"
        aria-modal="true"
        aria-label={`第 ${tour.index + 1} 步，共 ${tourSteps.length} 步`}
        tabIndex={-1}
        ref={card}
        style={{ position: "fixed", ...cardStyle }}
      >
        <header className="tour-head">
          <div>
            <span className="tiny-label">
              {tour.index + 1} / {tourSteps.length}
            </span>
            <h3>{step.title}</h3>
          </div>
          <button className="icon-button" aria-label="关闭导览" onClick={onClose}>
            ×
          </button>
        </header>
        <p>{step.body}</p>
        <footer className="tour-foot">
          <button className="text-button" onClick={onClose}>
            跳过指引
          </button>
          <div className="inline-actions">
            <Button
              size="sm"
              onClick={() => onIndex(tour.index - 1)}
              disabled={tour.index === 0}
            >
              上一步
            </Button>
            <Button
              size="sm"
              variant="default"
              onClick={() =>
                lastIndex ? onFinish() : onIndex(tour.index + 1)
              }
            >
              {lastIndex
                ? tour.origin === "first-entry"
                  ? "进入新手起步"
                  : "返回刚才的工作"
                : "下一步"}
            </Button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
