import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "./ui/button";
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {
    /* Local progress remains owned by ProjectStore. */
  }
  render() {
    if (this.state.failed)
      return (
        <div className="workspace-loading" role="alert">
          <AlertCircle />
          <h3>工作空间暂时无法显示</h3>
          <p>已保存的项目资料仍保留。请刷新页面重新载入。</p>
          <Button onClick={() => location.reload()}>
            <RefreshCw />
            重新载入
          </Button>
        </div>
      );
    return this.props.children;
  }
}
