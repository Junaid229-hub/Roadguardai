// Fast Client-side Image Optimizer for Ultra-low Latency Analysis
export async function optimizeImageForAnalysis(dataUrl: string, maxDimension: number = 1200): Promise<string> {
  return new Promise((resolve) => {
    // If not a data URL or small, return as is
    if (!dataUrl.startsWith('data:image')) {
      return resolve(dataUrl);
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      let width = img.width;
      let height = img.height;

      // Only resize if larger than maxDimension
      if (width <= maxDimension && height <= maxDimension && dataUrl.length < 500000) {
        return resolve(dataUrl);
      }

      if (width > height) {
        if (width > maxDimension) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        }
      } else {
        if (height > maxDimension) {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return resolve(dataUrl);
      }

      ctx.drawImage(img, 0, 0, width, height);
      // High performance 0.85 quality JPEG
      const optimizedUrl = canvas.toDataURL('image/jpeg', 0.85);
      resolve(optimizedUrl);
    };

    img.onerror = () => {
      resolve(dataUrl);
    };

    img.src = dataUrl;
  });
}
