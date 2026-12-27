import axios from 'axios';
import { optimizeImageForAnalysis } from '../utils/imageOptimizer';
import { normalizeAnalysisResult, NormalizedAnalysisResult } from '../utils/civicLogic';
import { Location } from '../types';

export async function analyzeInfrastructureImage(
  base64Image: string,
  location?: Location
): Promise<NormalizedAnalysisResult> {
  // 1. Optimize image client-side to minimize payload and latency
  const optimized = await optimizeImageForAnalysis(base64Image, 1000);

  // 2. Call server-side API where the user's account GEMINI_API_KEY resides securely
  try {
    const res = await axios.post(
      '/api/analyze-image',
      {
        image: optimized,
        location,
      },
      { timeout: 45000 }
    );

    if (!res.data?.success || !res.data?.data) {
      throw new Error(res.data?.error || 'AI inspection returned an invalid response.');
    }

    return normalizeAnalysisResult(res.data.data, location);
  } catch (err: any) {
    const serverMessage = err?.response?.data?.error;
    if (serverMessage) {
      throw new Error(serverMessage);
    }
    if (err?.code === 'ECONNABORTED' || /timeout/i.test(String(err?.message || ''))) {
      throw new Error('AI inspection timed out. Please try again in a moment.');
    }
    throw new Error(err?.message || 'Unable to reach the AI inspection service. Please try again.');
  }
}
