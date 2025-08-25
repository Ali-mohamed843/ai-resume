export interface PdfConversionResult {
  imageUrl: string;
  file: File | null;
  error?: string;
}

let pdfjsLib: any = null;
let isLoading = false;
let loadPromise: Promise<any> | null = null;

async function loadPdfJs(): Promise<any> {
  if (pdfjsLib) return pdfjsLib;
  if (loadPromise) return loadPromise;

  isLoading = true;
  
  try {
    // @ts-expect-error - pdfjs-dist/build/pdf.mjs is not a module
    loadPromise = import("pdfjs-dist/build/pdf.mjs").then((lib) => {
      // Get the library version and use matching worker
      const version = lib.version || '4.0.379';
      console.log('PDF.js version:', version);
      
      // Use the same version for worker
      lib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${version}/pdf.worker.min.mjs`;
      
      pdfjsLib = lib;
      isLoading = false;
      return lib;
    });

    return await loadPromise;
  } catch (error) {
    console.error("Failed to load PDF.js:", error);
    throw new Error(`Unable to load PDF.js library: ${error}`);
  }
}

export async function convertPdfToImage(
  file: File
): Promise<PdfConversionResult> {
  try {
    console.log("Starting PDF conversion for:", file.name);
    
    // Validate file
    if (!file || file.type !== 'application/pdf') {
      throw new Error("Invalid file: must be a PDF");
    }

    console.log("Loading PDF.js library...");
    const lib = await loadPdfJs();
    
    console.log("Reading file as array buffer...");
    const arrayBuffer = await file.arrayBuffer();
    
    if (arrayBuffer.byteLength === 0) {
      throw new Error("File is empty or corrupted");
    }

    console.log("Loading PDF document...");
    const pdf = await lib.getDocument({ data: arrayBuffer }).promise;
    
    console.log(`PDF loaded successfully. Pages: ${pdf.numPages}`);
    const page = await pdf.getPage(1);

    console.log("Creating canvas...");
    const viewport = page.getViewport({ scale: 2.0 }); // Reduced scale for better performance
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Failed to get canvas 2D context");
    }

    canvas.width = viewport.width;
    canvas.height = viewport.height;

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";

    console.log("Rendering PDF page to canvas...");
    await page.render({ canvasContext: context, viewport }).promise;

    console.log("Converting canvas to blob...");
    return new Promise((resolve) => {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            console.log("Successfully converted to blob");
            // Create a File from the blob with the same name as the pdf
            const originalName = file.name.replace(/\.pdf$/i, "");
            const imageFile = new File([blob], `${originalName}.png`, {
              type: "image/png",
            });

            resolve({
              imageUrl: URL.createObjectURL(blob),
              file: imageFile,
            });
          } else {
            console.error("Failed to create blob from canvas");
            resolve({
              imageUrl: "",
              file: null,
              error: "Failed to create image blob from canvas",
            });
          }
        },
        "image/png",
        0.95 // Slightly reduced quality for better performance
      );
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error("PDF conversion error:", errorMessage, err);
    
    return {
      imageUrl: "",
      file: null,
      error: `Failed to convert PDF: ${errorMessage}`,
    };
  }
}