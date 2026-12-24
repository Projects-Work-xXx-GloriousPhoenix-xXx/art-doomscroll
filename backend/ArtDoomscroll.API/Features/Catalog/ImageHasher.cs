using SkiaSharp;

namespace ArtDoomscroll.API.Features.Catalog;

// Perceptual hashes of a picture (docs/duplicates.md, step 3): the same picture resized or recompressed gets hashes a
// few bits apart; another picture about half the bits. pHash: the 8×8 lowest frequencies of the DCT of a 32×32 grey
// copy, each bit "above the median". dHash: a 9×8 grey copy, each bit "brighter than the pixel to its right".
// Decoding and resizing with SkiaSharp (MIT; native Linux build without dependencies for the Docker image).
public static class ImageHasher
{
    // Blank: (almost) one flat color, by the darkest and the brightest of 32×32 spots. Its hashes say nothing: all blank
    // pictures would look the same.
    private const double BlankRange = 8;

    public readonly record struct Hashes(long PHash, long DHash, bool Blank);

    // Null if the bytes are not a picture SkiaSharp can read.
    public static Hashes? Compute(ReadOnlySpan<byte> file)
    {
        using var data = SKData.CreateCopy(file);
        using var codec = SKCodec.Create(data);
        if (codec is null) return null;
        using var bitmap = SKBitmap.Decode(codec);
        if (bitmap is null || bitmap.Width < 8 || bitmap.Height < 8) return null;
        var pixels = Grey(bitmap, Size, Size);
        return new Hashes(PHash(pixels), DHash(bitmap), pixels.Max() - pixels.Min() < BlankRange);
    }

    public static int Distance(long a, long b) => System.Numerics.BitOperations.PopCount((ulong)(a ^ b));

    private const int Size = 32;

    private static long PHash(double[] pixels)
    {
        const int size = Size, low = 8;

        // 2D DCT-II, only the low frequencies are needed.
        var cos = new double[low, size];
        for (var u = 0; u < low; u++)
        for (var x = 0; x < size; x++)
            cos[u, x] = Math.Cos((2 * x + 1) * u * Math.PI / (2 * size));
        var coeffs = new double[low * low];
        for (var u = 0; u < low; u++)
        for (var v = 0; v < low; v++)
        {
            double sum = 0;
            for (var y = 0; y < size; y++)
            for (var x = 0; x < size; x++)
                sum += pixels[y * size + x] * cos[u, y] * cos[v, x];
            coeffs[u * low + v] = sum;
        }

        // The median without the DC term (the average brightness, far above the rest).
        var median = coeffs.Skip(1).Order().ElementAt((low * low - 1) / 2);
        long hash = 0;
        for (var i = 0; i < low * low; i++)
            if (coeffs[i] > median) hash |= 1L << i;
        return hash;
    }

    private static long DHash(SKBitmap source)
    {
        var pixels = Grey(source, 9, 8);
        long hash = 0;
        var bit = 0;
        for (var y = 0; y < 8; y++)
        for (var x = 0; x < 8; x++, bit++)
            if (pixels[y * 9 + x] > pixels[y * 9 + x + 1]) hash |= 1L << bit;
        return hash;
    }

    // Scaled down (mipmaps: an average of the area, not every n-th pixel) and turned to brightness.
    private static double[] Grey(SKBitmap source, int width, int height)
    {
        var info = new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Unpremul);
        using var small = source.Resize(info, new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear))
            ?? throw new InvalidOperationException("Could not resize the picture.");
        var result = new double[width * height];
        for (var y = 0; y < height; y++)
        for (var x = 0; x < width; x++)
        {
            var c = small.GetPixel(x, y);
            result[y * width + x] = 0.299 * c.Red + 0.587 * c.Green + 0.114 * c.Blue;
        }
        return result;
    }
}
