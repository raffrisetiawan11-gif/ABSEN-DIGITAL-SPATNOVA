import QRCode from 'qrcode';
import { Student } from '../types/attendance';

export async function generateQrDataUrl(text: string, width = 320): Promise<string> {
  return QRCode.toDataURL(text, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
}

export async function downloadStudentCardPng(student: Student, schoolName: string, academicYear?: string): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Card background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle top bar accent
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, 0, canvas.width, 132);

  // Outer border
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  // School name header
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = '700 30px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(schoolName.slice(0, 32), canvas.width / 2, 62);

  ctx.fillStyle = '#CCFBF1';
  ctx.font = '500 20px "DM Sans", Arial, sans-serif';
  const subTitle = academicYear ? `KARTU ABSENSI SISWA · ${academicYear}` : 'KARTU ABSENSI SISWA';
  ctx.fillText(subTitle, canvas.width / 2, 100);

  // QR Code image
  const qrUrl = await generateQrDataUrl(student.nis, 420);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Gagal memuat gambar QR'));
    img.src = qrUrl;
  });

  // Clean QR container box
  const boxSize = 440;
  const boxX = (canvas.width - boxSize) / 2;
  const boxY = 186;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(boxX, boxY, boxSize, boxSize);
  ctx.drawImage(img, boxX + 20, boxY + 20, boxSize - 40, boxSize - 40);

  // Student info
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 34px "Plus Jakarta Sans", Arial, sans-serif';
  const nameDisplay = student.name.length > 26 ? `${student.name.slice(0, 25)}…` : student.name;
  ctx.fillText(nameDisplay, canvas.width / 2, 706);

  ctx.fillStyle = '#0F766E';
  ctx.font = '600 28px "JetBrains Mono", monospace';
  ctx.fillText(`NIS ${student.nis}`, canvas.width / 2, 760);

  ctx.fillStyle = '#475569';
  ctx.font = '500 26px "DM Sans", Arial, sans-serif';
  const genderText = student.gender ? ` · ${student.gender === 'L' ? 'Laki-laki' : 'Perempuan'}` : '';
  ctx.fillText(`Kelas ${student.className}${genderText}`, canvas.width / 2, 810);

  // Bottom hairline & footer note
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 868);
  ctx.lineTo(canvas.width - 64, 868);
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = '500 18px "DM Sans", Arial, sans-serif';
  ctx.fillText('Tunjukkan QR Code ini ke pemindai saat hadir di sekolah', canvas.width / 2, 912);

  // Trigger download
  const link = document.createElement('a');
  const safeName = student.name.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28);
  link.download = `Kartu_QR_${student.nis}_${safeName}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
