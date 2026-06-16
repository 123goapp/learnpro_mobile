import * as fs from 'fs';
import * as path from 'path';

/**
 * 2026-06-16: ảnh đính kèm Hỗ trợ trực tuyến mất khi vào lại — `uploadAttachmentToR2`
 * build URL `https://${bucket}.${dnsRecordName}/${key}`, nhưng DNS_RECORD_NAME giờ là
 * CUSTOM DOMAIN đầy đủ đã bind vào bucket → host `{bucket}.{DNS}` KHÔNG resolve → ảnh
 * hỏng. Đúng class bug avatar (§6 2026-06-11) nhưng support-chat bị sót. Source-scan
 * lock để không tái phát (service có quá nhiều dep cho behavioral test).
 */
const SRC = fs.readFileSync(
  path.join(__dirname, 'support-chat.service.ts'),
  'utf-8',
);

describe('support-chat attachment URL scheme', () => {
  it('builds the public URL from DNS_RECORD_NAME only (custom domain)', () => {
    expect(SRC).toContain('return `https://${this.dnsRecordName}/${key}`;');
  });

  it('does NOT prefix the bucket name onto the host (broken {bucket}.{dns})', () => {
    expect(SRC).not.toContain('${this.bucket}.${this.dnsRecordName}');
  });
});
