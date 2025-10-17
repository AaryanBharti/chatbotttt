const container = document.querySelector(".container");
const chatsContainer = document.querySelector(".chats-container");
const promptForm = document.querySelector(".prompt-form");
const promptInput = promptForm.querySelector(".prompt-input");
const fileInput = promptForm.querySelector("#file-input");
const fileUploadWrapper = promptForm.querySelector(".file-upload-wrapper");
const themeToggleBtn = document.querySelector("#theme-toggle-btn");

// API Setup
const GEMINI_API_KEY = "AIzaSyDiJCqRv81q5gyycuGrjQ7NSJEd-xbHMdQ";
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;
const HUGGINGFACE_API_KEY = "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"; // Hugging Face API key
const HUGGINGFACE_API_URL = "https://api-inference.huggingface.co/models/gpt2"; // Using GPT-2 as an example model for text generation
const WEATHER_API_KEY = "8f2a3de9d61df9bdb1e9d487f5cab6d2"; // OpenWeatherMap API key
const WEATHER_API_URL = "https://api.openweathermap.org/data/2.5/weather";

let controller, typingInterval;
const chatHistory = [];
const userData = { message: "", file: {} };

// Set initial theme from local storage
const isLightTheme = localStorage.getItem("themeColor") === "light_mode";
document.body.classList.toggle("light-theme", isLightTheme);
themeToggleBtn.textContent = isLightTheme ? "dark_mode" : "light_mode";

// Function to create message elements
const createMessageElement = (content, ...classes) => {
  const div = document.createElement("div");
  div.classList.add("message", ...classes);
  div.innerHTML = content;
  return div;
};

// Scroll to the bottom of the container
const scrollToBottom = () => container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });

// Simulate typing effect for bot responses
const typingEffect = (text, textElement, botMsgDiv) => {
  textElement.textContent = "";
  const words = text.split(" ");
  let wordIndex = 0;
  typingInterval = setInterval(() => {
    if (wordIndex < words.length) {
      textElement.textContent += (wordIndex === 0 ? "" : " ") + words[wordIndex++];
      scrollToBottom();
    } else {
      clearInterval(typingInterval);
      botMsgDiv.classList.remove("loading");
      document.body.classList.remove("bot-responding");
    }
  }, 40); // 40 ms delay
};

// Function to detect query type and extract relevant information
const parseQuery = (message, context = []) => {
  const lowerMessage = message.toLowerCase();
  const lastQuery = context.length > 0 ? context[context.length - 1].parts[0].text.toLowerCase() : "";
  
  // Weather query
  if (lowerMessage.includes("weath") || lowerMessage.includes("weather")) {
    const cityMatch = lowerMessage.match(/in (\w+)/i) || (lastQuery.includes("weather") ? lastQuery.match(/in (\w+)/i) : null);
    return { type: "weather", value: cityMatch ? cityMatch[1] : null };
  }
  
  // Date or Time query
  if (lowerMessage.includes("date") || lowerMessage.includes("time") || lowerMessage.includes("today")) {
    const locationMatch = lowerMessage.match(/in (\w+)/i) || (lastQuery.includes("date") || lastQuery.includes("time") ? lastQuery.match(/in (\w+)/i) : null);
    let location = locationMatch ? locationMatch[1] : null;
    if (location && location.toLowerCase() === "india") {
      location = "India";
    }
    if (lowerMessage.includes("time")) {
      return { type: "time", value: location };
    }
    return { type: "date", value: location };
  }
  return { type: "general", value: null };
};

// Function to fetch weather data
const fetchWeather = async (city) => {
  if (!city) {
    return "Please specify a city (e.g., 'weather in Delhi').";
  }
  try {
    const response = await fetch(`${WEATHER_API_URL}?q=${city}&appid=${WEATHER_API_KEY}&units=metric`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "City not found");
    return `Weather in ${city}: ${data.weather[0].description}, ${data.main.temp}°C, Humidity: ${data.main.humidity}%`;
  } catch (error) {
    return `Sorry, I couldn't fetch the weather for ${city}. Please check a weather service like Google Weather or AccuWeather.`;
  }
};

// Function to get local date or time
const getLocalDateTime = (type, locationContext = null) => {
  const now = new Date();
  if (type === "date") {
    const dateOptions = { year: 'numeric', month: 'long', day: 'numeric' };
    const formattedDate = now.toLocaleDateString(undefined, dateOptions);
    return locationContext ? `Today is ${formattedDate} (local time, ${locationContext} context).` : `Today is ${formattedDate}.`;
  } else if (type === "time") {
    const timeOptions = { hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: true };
    const formattedTime = now.toLocaleTimeString(undefined, timeOptions);
    return locationContext ? `The current time is ${formattedTime} (local time, ${locationContext} context).` : `The current time is ${formattedTime}.`;
  }
  return "Invalid query type.";
};

// Function to fetch text response from Hugging Face API
const fetchHuggingFaceResponse = async (prompt) => {
  try {
    const response = await fetch(HUGGINGFACE_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${HUGGINGFACE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: prompt,
        parameters: {
          max_length: 50, // Limit response length
          temperature: 0.7, // Control creativity
        },
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Hugging Face API error");
    return data[0]?.generated_text || "Sorry, I couldn't generate a response.";
  } catch (error) {
    return `Error with Hugging Face API: ${error.message}`;
  }
};

// Make the API call and generate the bot's response
const generateResponse = async (botMsgDiv) => {
  const textElement = botMsgDiv.querySelector(".message-text");
  controller = new AbortController();

  // Add user message and file data to the chat history
  chatHistory.push({
    role: "user",
    parts: [{ text: userData.message }, ...(userData.file.data ? [{ inline_data: (({ fileName, isImage, ...rest }) => rest)(userData.file) }] : [])],
  });

  // Parse the user query with context from chat history
  const query = parseQuery(userData.message, chatHistory);

  try {
    let responseText = "";

    // Handle weather, date, or time queries
    if (query.type === "weather" && query.value) {
      responseText = await fetchWeather(query.value);
    } else if (query.type === "date" || query.type === "time") {
      responseText = getLocalDateTime(query.type, query.value);
    } else {
      // Try Hugging Face API for general queries
      responseText = await fetchHuggingFaceResponse(userData.message);
      // If Hugging Face fails or returns a poor response, fall back to Gemini API
      if (responseText.includes("Error") || responseText.length < 10) {
        const response = await fetch(GEMINI_API_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: chatHistory }),
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error.message);
        responseText = data.candidates[0].content.parts[0].text.replace(/\*\*([^*]+)\*\*/g, "$1").trim();
      }
    }

    // Display response with typing effect
    typingEffect(responseText, textElement, botMsgDiv);
    chatHistory.push({ role: "model", parts: [{ text: responseText }] });
  } catch (error) {
    textElement.textContent = error.name === "AbortError" ? "Response generation stopped." : error.message;
    textElement.style.color = "#d62939";
    botMsgDiv.classList.remove("loading");
    document.body.classList.remove("bot-responding");
    scrollToBottom();
  } finally {
    userData.file = {};
  }
};

// Handle the form submission
const handleFormSubmit = (e) => {
  e.preventDefault();
  const userMessage = promptInput.value.trim();
  if (!userMessage || document.body.classList.contains("bot-responding")) return;
  userData.message = userMessage;
  promptInput.value = "";
  document.body.classList.add("chats-active", "bot-responding");
  fileUploadWrapper.classList.remove("file-attached", "img-attached", "active");

  // Generate user message HTML with optional file attachment
  const userMsgHTML = `
    <p class="message-text"></p>
    ${userData.file.data ? (userData.file.isImage ? `<img src="data:${userData.file.mime_type};base64,${userData.file.data}" class="img-attachment" />` : `<p class="file-attachment"><span class="material-symbols-rounded">description</span>${userData.file.fileName}</p>`) : ""}
  `;
  const userMsgDiv = createMessageElement(userMsgHTML, "user-message");
  userMsgDiv.querySelector(".message-text").textContent = userData.message;
  chatsContainer.appendChild(userMsgDiv);
  scrollToBottom();

  setTimeout(() => {
    // Generate bot message HTML and add in the chat container
    const botMsgHTML = `<img class="avatar" src="gemini.svg" /> <p class="message-text">Just a sec...</p>`;
    const botMsgDiv = createMessageElement(botMsgHTML, "bot-message", "loading");
    chatsContainer.appendChild(botMsgDiv);
    scrollToBottom();
    generateResponse(botMsgDiv);
  }, 600); // 600 ms delay
};

// Handle file input change (file upload)
fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  if (!file) return;
  const isImage = file.type.startsWith("image/");
  const reader = new FileReader();
  reader.readAsDataURL(file);
  reader.onload = (e) => {
    fileInput.value = "";
    const base64String = e.target.result.split(",")[1];
    fileUploadWrapper.querySelector(".file-preview").src = e.target.result;
    fileUploadWrapper.classList.add("active", isImage ? "img-attached" : "file-attached");
    // Store file data in userData obj
    userData.file = { fileName: file.name, data: base64String, mime_type: file.type, isImage };
  };
});

// Cancel file upload
document.querySelector("#cancel-file-btn").addEventListener("click", () => {
  userData.file = {};
  fileUploadWrapper.classList.remove("file-attached", "img-attached", "active");
});

// Stop Bot Response
document.querySelector("#stop-response-btn").addEventListener("click", () => {
  controller?.abort();
  userData.file = {};
  clearInterval(typingInterval);
  chatsContainer.querySelector(".bot-message.loading")?.classList.remove("loading");
  document.body.classList.remove("bot-responding");
});

// Toggle dark/light theme
themeToggleBtn.addEventListener("click", () => {
  const isLightTheme = document.body.classList.toggle("light-theme");
  localStorage.setItem("themeColor", isLightTheme ? "light_mode" : "dark_mode");
  themeToggleBtn.textContent = isLightTheme ? "dark_mode" : "light_mode";
});

// Delete all chats
document.querySelector("#delete-chats-btn").addEventListener("click", () => {
  chatHistory.length = 0;
  chatsContainer.innerHTML = "";
  document.body.classList.remove("chats-active", "bot-responding");
});

// Handle suggestions click
document.querySelectorAll(".suggestions-item").forEach((suggestion) => {
  suggestion.addEventListener("click", () => {
    promptInput.value = suggestion.querySelector(".text").textContent;
    promptForm.dispatchEvent(new Event("submit"));
  });
});

// Show/hide controls for mobile on prompt input focus
document.addEventListener("click", ({ target }) => {
  const wrapper = document.querySelector(".prompt-wrapper");
  const shouldHide = target.classList.contains("prompt-input") || (wrapper.classList.contains("hide-controls") && (target.id === "add-file-btn" || target.id === "stop-response-btn"));
  wrapper.classList.toggle("hide-controls", shouldHide);
});

// Add event listeners for form submission and file input click
promptForm.addEventListener("submit", handleFormSubmit);
promptForm.querySelector("#add-file-btn").addEventListener("click", () => fileInput.click());