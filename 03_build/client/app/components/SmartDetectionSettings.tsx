"use client";

export default function SmartDetectionSettings() {
  return (
    <section className="ff-settings-card secondary" style={{ alignItems: "flex-start" }}>
      <div className="ff-settings-icon">◷</div>
      <div className="ff-settings-copy" style={{ flex: 1 }}>
        <h2>AI dự đoán giao dịch theo thời điểm sử dụng</h2>
        <p>FinFuture tạm ngừng GPS và không thu thập vị trí. Hướng phát triển tiếp theo là đối chiếu lịch sử chi tiêu theo giờ, thứ trong tuần với thời điểm bạn mở và sử dụng FinFuture để đưa ra lời nhắc xác nhận giao dịch.</p>
        <small>GPS: Đã tạm ngừng · Không theo dõi vị trí</small>
        <p className="ff-settings-message" role="status">Lưu ý: phiên bản web hiện tại không thể phát hiện lúc bạn mở khóa iPhone hoặc đo 10 giây sử dụng toàn thiết bị khi FinFuture không mở. Hiện có thể theo dõi phiên sử dụng bên trong FinFuture; theo dõi mức sử dụng thiết bị cần nghiên cứu ứng dụng iOS native và quyền Screen Time của Apple.</p>
      </div>
    </section>
  );
}
