import { Suspense, useEffect, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Grid, Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { useWorkspaceStore } from "../store/workspaceStore";
import "./Workspace3D.css";

function CameraRig({ controlsRef }) {
  const cameraGoal = useWorkspaceStore((s) => s.scene.camera);
  const { camera } = useThree();
  const animating = useRef(false);
  const goalPos = useRef(new THREE.Vector3(0, 2.7, 9.6));
  const goalTarget = useRef(new THREE.Vector3(0, 0.2, -0.4));

  useEffect(() => {
    if (cameraGoal?.position && cameraGoal?.target) {
      goalPos.current.set(...cameraGoal.position);
      goalTarget.current.set(...cameraGoal.target);
      animating.current = true;
    }
  }, [cameraGoal]);

  useFrame((_, delta) => {
    if (!animating.current) return;
    const step = Math.min(1, delta * 4.5);
    camera.position.lerp(goalPos.current, step);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(goalTarget.current, step);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(goalPos.current) < 0.04) {
      animating.current = false;
    }
  });

  return null;
}

function AgentCore({ obj, agentStatus, onSelect }) {
  const outerRef = useRef(null);
  const innerRef = useRef(null);

  const activeColor =
    agentStatus === "thinking"
      ? "#22d3ee"
      : agentStatus === "waiting_approval"
      ? "#f59e0b"
      : agentStatus === "error"
      ? "#f43f5e"
      : obj.color || "#34d399";

  useFrame((state, delta) => {
    const speed = agentStatus === "thinking" ? 2.4 : 0.65;
    if (outerRef.current) {
      outerRef.current.rotation.y += delta * speed;
      outerRef.current.rotation.x += delta * (speed * 0.45);
    }
    if (innerRef.current) {
      const pulse =
        agentStatus === "thinking"
          ? 1 + Math.sin(state.clock.elapsedTime * 5) * 0.14
          : 1 + Math.sin(state.clock.elapsedTime * 2) * 0.04;
      innerRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <Float speed={1.8} rotationIntensity={0.25} floatIntensity={0.35}>
      <group
        position={obj.position}
        scale={obj.scale}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(obj);
        }}
      >
        <mesh ref={outerRef}>
          <icosahedronGeometry args={[0.9, 1]} />
          <meshStandardMaterial
            color={activeColor}
            emissive={activeColor}
            emissiveIntensity={agentStatus === "thinking" ? 1.1 : 0.45}
            wireframe
          />
        </mesh>
        <mesh ref={innerRef}>
          <octahedronGeometry args={[0.45, 0]} />
          <meshStandardMaterial
            color={activeColor}
            emissive={activeColor}
            emissiveIntensity={agentStatus === "thinking" ? 1.6 : 0.7}
            roughness={0.2}
          />
        </mesh>
      </group>
    </Float>
  );
}

function MonitorObject({ obj, isActive, previewLines, agentStatus, onSelect }) {
  const isWorking = agentStatus === "thinking";
  const accent = obj.color || "#22d3ee";
  const width = obj.type === "panel" ? 3.5 : 3.1;
  const height = obj.type === "panel" ? 1.15 : 2.0;

  return (
    <group
      position={obj.position}
      rotation={obj.rotation || [0, 0, 0]}
      scale={obj.scale || [1, 1, 1]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(obj);
      }}
    >
      {/* Monitor Chassis */}
      <mesh>
        <boxGeometry args={[width, height, 0.1]} />
        <meshStandardMaterial
          color="#0f172a"
          metalness={0.6}
          roughness={0.35}
          emissive={isActive || isWorking ? accent : "#000000"}
          emissiveIntensity={isWorking ? 0.28 : isActive ? 0.18 : 0}
        />
      </mesh>
      {/* Screen Backing */}
      <mesh position={[0, 0, 0.06]}>
        <boxGeometry args={[width - 0.16, height - 0.16, 0.02]} />
        <meshBasicMaterial color="#050b16" />
      </mesh>
      {/* Stand neck for monitors */}
      {obj.type === "monitor" && (
        <mesh position={[0, -height / 2 - 0.28, -0.05]}>
          <boxGeometry args={[0.14, 0.56, 0.12]} />
          <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
        </mesh>
      )}
      <Html
        transform
        position={[0, 0, 0.09]}
        distanceFactor={4.2}
        style={{ pointerEvents: "auto" }}
      >
        <button
          type="button"
          className={`monitor-card ${obj.type === "panel" ? "monitor-wide" : ""} ${
            isActive ? "is-active" : ""
          } ${isWorking ? "is-working" : ""}`}
          style={{ "--monitor-accent": accent }}
          onClick={() => onSelect(obj)}
          aria-label={`Focus ${obj.label}`}
        >
          <div className="monitor-card-head">
            <span className="monitor-dot" />
            <span className="monitor-title">{obj.label}</span>
            <span className="monitor-badge">
              {isWorking ? "ACTIVE" : "OPEN"}
            </span>
          </div>
          <div className="monitor-card-body">
            {previewLines.map((line, i) => (
              <div key={i} className="monitor-line">
                {line}
              </div>
            ))}
          </div>
        </button>
      </Html>
    </group>
  );
}

function GenericPrimitive({ obj, onSelect }) {
  const color = obj.color || "#38bdf8";
  return (
    <group
      position={obj.position}
      rotation={obj.rotation || [0, 0, 0]}
      scale={obj.scale || [1, 1, 1]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(obj);
      }}
    >
      <mesh>
        {obj.type === "sphere" || obj.type === "node" ? (
          <sphereGeometry args={[0.55, 20, 20]} />
        ) : obj.type === "cylinder" ? (
          <cylinderGeometry args={[0.45, 0.45, 1.0, 20]} />
        ) : (
          <boxGeometry args={[1, 1, 1]} />
        )}
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.25}
          metalness={0.4}
          roughness={0.35}
        />
      </mesh>
      {obj.label && (
        <Html position={[0, 0.85, 0]} center distanceFactor={6}>
          <div className="primitive-tag">{obj.label}</div>
        </Html>
      )}
    </group>
  );
}

function VirtualDesk({ agentStatus }) {
  const glowColor =
    agentStatus === "thinking"
      ? "#22d3ee"
      : agentStatus === "waiting_approval"
      ? "#f59e0b"
      : "#164e63";

  return (
    <group>
      {/* Main Desk Surface */}
      <mesh position={[0, -1.45, 0.25]}>
        <boxGeometry args={[9.4, 0.16, 3.8]} />
        <meshStandardMaterial color="#0f1b2e" metalness={0.65} roughness={0.35} />
      </mesh>
      {/* Desk Edge Neon Strip */}
      <mesh position={[0, -1.45, 2.16]}>
        <boxGeometry args={[9.2, 0.04, 0.03]} />
        <meshStandardMaterial
          color={glowColor}
          emissive={glowColor}
          emissiveIntensity={agentStatus === "thinking" ? 1.4 : 0.6}
        />
      </mesh>
      {/* Desk Pedestal */}
      <mesh position={[0, -2.02, 0.2]}>
        <boxGeometry args={[0.7, 1.0, 0.7]} />
        <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.5} />
      </mesh>
      {/* Low-poly Keyboard */}
      <mesh position={[-0.25, -1.34, 1.25]} rotation={[-0.08, 0, 0]}>
        <boxGeometry args={[1.65, 0.05, 0.55]} />
        <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
      </mesh>
      {/* Low-poly Mouse */}
      <mesh position={[1.05, -1.34, 1.28]}>
        <boxGeometry args={[0.28, 0.06, 0.44]} />
        <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
      </mesh>
    </group>
  );
}

export default function Workspace3D({ onPanelOpen }) {
  const controlsRef = useRef(null);
  const scene = useWorkspaceStore((s) => s.scene);
  const activePanel = useWorkspaceStore((s) => s.activePanel);
  const agentStatus = useWorkspaceStore((s) => s.agentStatus);
  const selectedModel = useWorkspaceStore((s) => s.selectedModel);
  const fileTree = useWorkspaceStore((s) => s.fileTree);
  const activeTabPath = useWorkspaceStore((s) => s.activeTabPath);
  const messages = useWorkspaceStore((s) => s.messages);
  const terminalLines = useWorkspaceStore((s) => s.terminalLines);
  const gitStatus = useWorkspaceStore((s) => s.gitStatus);
  const focusMonitorIn3D = useWorkspaceStore((s) => s.focusMonitorIn3D);
  const resetCamera = useWorkspaceStore((s) => s.resetCamera);

  function getPreviewLines(obj) {
    if (obj.panel === "editor") {
      return [
        activeTabPath ? `File: ${activeTabPath}` : "No file open",
        "Monaco Editor Ready",
        "Click to code",
      ];
    }
    if (obj.panel === "explorer") {
      const top = fileTree.slice(0, 2).map((f) => `${f.type === "directory" ? "▸" : "•"} ${f.name}`);
      return top.length ? [...top, `${fileTree.length} top entries`] : ["Projects/ empty", "Click to browse"];
    }
    if (obj.panel === "chat") {
      const lastMsg = messages[messages.length - 1];
      return [
        `Model: ${selectedModel}`,
        `State: ${agentStatus}`,
        lastMsg ? lastMsg.content.slice(0, 38) : "Ask AI to build...",
      ];
    }
    if (obj.panel === "terminal") {
      const lastTerm = terminalLines[terminalLines.length - 1];
      return [
        `Git: ${gitStatus.initialized ? gitStatus.branch : "uninitialized"}`,
        lastTerm ? lastTerm.text.slice(0, 46) : "Terminal ready",
      ];
    }
    return [obj.label || obj.id];
  }

  function handleSelect(obj) {
    focusMonitorIn3D(obj.id);
    if (obj.panel && onPanelOpen) {
      onPanelOpen(obj.panel);
    }
  }

  return (
    <div className="scene-shell">
      <Canvas
        camera={{ position: [0, 2.7, 9.6], fov: 46 }}
        dpr={[1, 1.5]}
        gl={{ antialias: false, powerPreference: "low-power" }}
      >
        <color attach="background" args={["#060b14"]} />
        <ambientLight intensity={1.15} />
        <directionalLight position={[5, 8, 6]} intensity={1.3} />
        <pointLight position={[0, 3.2, 1.5]} intensity={1.2} color="#38bdf8" />

        <Grid
          position={[0, -2.52, 0]}
          args={[32, 32]}
          cellSize={1}
          cellThickness={0.5}
          cellColor="#11283d"
          sectionColor="#0e7490"
          fadeDistance={24}
        />

        <Suspense fallback={null}>
          <VirtualDesk agentStatus={agentStatus} />
          {scene.objects.map((obj) => {
            if (obj.type === "holo_orb") {
              return (
                <AgentCore
                  key={obj.id}
                  obj={obj}
                  agentStatus={agentStatus}
                  onSelect={handleSelect}
                />
              );
            }
            if (obj.type === "monitor" || obj.type === "panel") {
              return (
                <MonitorObject
                  key={obj.id}
                  obj={obj}
                  isActive={activePanel === obj.panel}
                  previewLines={getPreviewLines(obj)}
                  agentStatus={agentStatus}
                  onSelect={handleSelect}
                />
              );
            }
            return (
              <GenericPrimitive key={obj.id} obj={obj} onSelect={handleSelect} />
            );
          })}
        </Suspense>

        <CameraRig controlsRef={controlsRef} />
        <OrbitControls
          ref={controlsRef}
          enablePan={false}
          minDistance={4.2}
          maxDistance={15}
          maxPolarAngle={Math.PI / 2 - 0.04}
        />
      </Canvas>

      <div className="scene-hud-top">
        <div className="scene-pill">
          <span
            className={`scene-dot ${agentStatus === "thinking" ? "pulsing" : ""}`}
          />
          <span>3D STUDIO · {agentStatus.toUpperCase()}</span>
        </div>
        <button
          type="button"
          className="scene-reset-btn"
          onClick={resetCamera}
        >
          Reset View
        </button>
      </div>

      <div className="scene-hud-bottom">
        <span>Drag to orbit · Scroll to zoom · Click any monitor to focus</span>
      </div>
    </div>
  );
}
