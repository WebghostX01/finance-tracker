import "dotenv/config";
import { createApp } from "./app.js";

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is not set");
}

const PORT = Number(process.env.PORT) || 4000;
createApp().listen(PORT, () => console.log(`Server running on port ${PORT}`));
