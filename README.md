# Stormbreaker AI – 3D Interactive Local Coding Agent

Stormbreaker AI is a self-hosted local AI coding studio for Windows combining:
- **React + Vite + Tailwind CSS + Monaco Editor**
- **3D Interactive Workspace** via **Three.js + React Three Fiber + Drei + Zustand + Framer Motion**
- **FastAPI + WebSocket Backend** with workspace-scoped file tools, restricted command execution, Git integration, interactive approval controls, and 3D scene-control tools
- **Local Ollama LLM Inference** with tool calling (`qwen3:8b`, `qwen2.5-coder:7b`, `llama3.2:3b`, or any installed Ollama model)

## Directory Structure

```text
storm ai/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── agent.py       # Ollama tool-calling loop & approval engine
│   │   ├── main.py        # FastAPI REST + WebSocket (/ws/agent) server
│   │   ├── scene.py       # 3D scene graph & spatial tool handlers
│   │   └── tools.py       # Workspace-scoped file, search, git, and terminal tools
│   ├── requirements.txt
│   └── venv/
├── frontend/
│   ├── src/
│   │   ├── api/client.js
│   │   ├── components/
│   │   │   ├── AiChat.jsx
│   │   │   ├── CodeEditor.jsx
│   │   │   ├── ProjectExplorer.jsx
│   │   │   ├── TerminalGitPanel.jsx
│   │   │   ├── Workspace3D.jsx
│   │   │   └── Workspace3D.css
│   │   ├── store/workspaceStore.js
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── main.jsx
│   └── package.json
├── Projects/              # Sandboxed coding workspace (includes demo-app/)
├── Backups/               # Automatic file backups before overwrites
└── README.md
```

## Running on Windows

### 1. Start Ollama (Terminal 1)
Ensure Ollama is running locally (`http://127.0.0.1:11434`):
```powershell
ollama serve
```
Recommended coding/tool-calling models:
```powershell
ollama pull qwen3:8b
# or
ollama pull qwen2.5-coder:7b
```
*(Any already installed model such as `llama3.2:3b` can also be selected in the UI dropdown.)*

### 2. Start the FastAPI Backend (Terminal 2)
```powershell
cd backend
.\venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 3. Start the React 3D Frontend (Terminal 3)
```powershell
cd frontend
npm run dev
```

Open `http://127.0.0.1:5173` (or `http://localhost:5173`) in your browser.
