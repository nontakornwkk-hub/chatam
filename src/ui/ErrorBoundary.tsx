import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="grid h-full place-items-center p-6 text-center">
        <div role="alert" className="card w-full max-w-sm space-y-4 p-8">
          <h1 className="text-2xl font-bold">แอปขัดข้อง</h1>
          <p>บิลที่บันทึกแล้วไม่หาย แต่รายการที่ยังไม่จ่ายต้องคีย์ใหม่</p>
          <button className="btn-main w-full" onClick={() => window.location.reload()}>เปิดแอปใหม่</button>
        </div>
      </main>
    );
  }
}
