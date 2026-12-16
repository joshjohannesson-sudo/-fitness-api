import Anthropic from "@anthropic-ai/sdk";

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Detect the image type from the base64 data (Claude needs the correct media_type)
function detectMediaType(base64) {
  if (base64.startsWith("/9j/")) return "image/jpeg";
  if (base64.startsWith("iVBORw0KGgo")) return "image/png";
  if (base64.startsWith("R0lGOD")) return "image/gif";
  if (base64.startsWith("UklGR")) return "image/webp";
  return "image/jpeg"; // sensible default
}

export default async function handler(req, res) {
  // Only allow POST requests
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    let { image } = req.body;

    if (!image) {
      return res.status(400).json({ error: "No image provided" });
    }

    // Strip a data URL prefix if the client sent one (e.g. "data:image/png;base64,...")
    image = image.replace(/^data:image\/\w+;base64,/, "");

    // Call Claude with vision capability
    const response = await anthropic.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 1024,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: detectMediaType(image),
                data: image,
              },
            },
            {
              type: "text",
              text: `Analyze this food image and provide ONLY a JSON response with these exact fields (no markdown, no explanations):
{
  "foodName": "exact name of the food",
  "portion": "estimated portion size",
  "calories": number,
  "protein": number,
  "carbs": number,
  "fat": number,
  "notes": "1-2 sentence nutritional note"
}`,
            },
          ],
        },
      ],
    });

    // Extract text from response
    const textBlock = response.content.find((block) => block.type === "text");
    if (!textBlock || !textBlock.text) {
      return res.status(500).json({ error: "No text in response" });
    }

    // Parse JSON from Claude's response
    const jsonMatch = textBlock.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return res.status(500).json({ error: "Could not parse food data" });
    }

    const foodData = JSON.parse(jsonMatch[0]);

    // Validate and ensure all fields exist
    const result = {
      foodName: foodData.foodName || "Unknown Food",
      portion: foodData.portion || "1 serving",
      calories: Math.round(foodData.calories || 0),
      protein: Math.round(foodData.protein || 0),
      carbs: Math.round(foodData.carbs || 0),
      fat: Math.round(foodData.fat || 0),
      notes: foodData.notes || "",
    };

    return res.status(200).json(result);
  } catch (error) {
    console.error("Error analyzing food:", error);
    return res
      .status(500)
      .json({ error: "Failed to analyze food", details: error.message });
  }
}
