/** ลิงก์หรือ QR จากเครื่องทดลองเปิดบนมือถือลูกค้าไม่ได้ */
export const isTrial = () => ['localhost', '127.0.0.1'].includes(window.location.hostname);
