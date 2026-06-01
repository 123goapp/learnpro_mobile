import axios from 'axios';

export async function downloadVoiceUrlToBuffer(voiceUrl: string): Promise<Buffer> {
  const res = await axios.get<ArrayBuffer>(voiceUrl, {
    responseType: 'arraybuffer',
    timeout: 15000,
  });

  return Buffer.from(res.data);
}
