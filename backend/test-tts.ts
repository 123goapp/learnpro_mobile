import axios from 'axios';
import * as fs from 'fs';

async function generateSpeechAxios() {
  const payload = {
    model: 'tts-1',
    input:
      'Mối quan hệ Việt Nam - Thái Lan đã gắn bó sâu sắc qua nhiều thế kỷ và quãng thời gian Chủ tịch Hồ Chí Minh. Mối quan hệ Việt Nam - Thái Lan đã gắn bó sâu sắc qua nhiều thế kỷ và quãng thời gian Chủ tịch Hồ Chí Minh. Mối quan hệ Việt Nam - Thái Lan đã gắn bó sâu sắc qua nhiều thế kỷ và quãng thời gian Chủ tịch Hồ Chí Minh',
    voice: 'alloy',
    response_format: 'mp3', // Hỗ trợ: mp3, opus, aac, flac
    instructions: 'Speak in a cheerful tone',
  };

  for (let i = 0; i < 300; i++) {
    try {
      const dateTime = new Date();
      const response = await axios({
        method: 'post',
        url: 'https://cortex-memory.com/v1/audio/speech',
        data: payload,
        headers: {
          Authorization: `Bearer vai-um4TyxOfEPNKiqUIZEr1jtUtHpRoqAleYHlVRfDLSJrfS4AX`,
          'Content-Type': 'application/json',
        },
        responseType: 'arraybuffer', // Quan trọng để nhận stream/binary data
      });

      // Save response data and timing (seconds) to files
      await fs.promises.writeFile('./output.mp3', response.data);
      const seconds = (new Date().getTime() - dateTime.getTime()) / 1000;
      console.log('Time taken (seconds):', seconds);
      await fs.promises.appendFile('./timing.txt', `delta_seconds: ${seconds}\n`);
      // Optionally inform via stderr to avoid linting rules about console.log
      console.error('File saved and timing recorded');
      new Promise((resolve) => setTimeout(resolve, 1000)); // Delay 1 second before next request
    } catch (error) {
      console.error('Axios TTS Error:', error);
    }
  }
}
// generateSpeechAxios();

async function callOpenAIChatService() {
  const payload = {
    content:
      'Mối quan hệ Việt Nam - Thái Lan đã gắn bó sâu sắc qua nhiều thế kỷ và quãng thời gian Chủ tịch Hồ Chí Minh. Mối quan hệ Việt Nam - Thái Lan đã gắn bó sâu sắc qua nhiều thế kỷ và quãng thời gian Chủ tịch Hồ Chí Minh. Mối quan hệ Việt Nam - Thái Lan đã gắn bó sâu sắc qua nhiều thế kỷ và quãng thời gian Chủ tịch Hồ Chí Minh',
    voice: 'alloy',
    instructions: 'Speak in a cheerful tone',
    stream: false,
    type: 'openai',
  };
  for (let i = 0; i < 300; i++) {
    try {
      const dateTime = new Date();
      const response = await axios.post(
        `https://aichat.nowtechai.com/now/v1/ai-proxy/text-to-speech`,
        payload,
        {
          headers: {
            Test: 'N7@qV!z4R$y2Gm#Xk9Lp%Wd6Jh*Tb8F',
            'Content-Type': 'application/json',
          },
        },
      );
      const seconds = (new Date().getTime() - dateTime.getTime()) / 1000;
      console.log('Time taken (seconds):', seconds);
    } catch (error) {
      console.error('OpenAI Chat Service Error:', error);
    }
  }

  console.log("Call OPENAI Chat Service completed");
}

callOpenAIChatService();
