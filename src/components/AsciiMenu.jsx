"use client";

import { useRef, useState, useMemo, useEffect, useCallback } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text3D, Center } from "@react-three/drei";
import { usePageTransition } from "@/components/PageTransition";

const menuOptions = [
  // { label: "about", route: "/about" },
  { label: "videos", route: "/videos" },
  // { label: "blog", route: "/blog" },
  { label: "shop", route: "/shop" },
];

export default function AsciiMenu() {
  const { navigate } = usePageTransition();
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const size = useThree((state) => state.size);
  const viewport = useThree((state) => state.viewport);

  const isMobile = size.width < 768 || size.width < size.height;

  useEffect(() => {
    document.body.style.cursor = hoveredIndex !== null ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hoveredIndex]);

  // Desktop: classic staggered layout. Mobile/portrait: centered vertical stack
  // dynamically fitted to the actual 3D viewport frustum so nothing clips.
  const isExpandedMobileMenu = menuOptions.length > 2;
  const titlePosition = isMobile
    ? [0, isExpandedMobileMenu ? 2.75 : 2.25, 0]
    : [-2, 2.5, 0];
  const menuPosition = isMobile
    ? [0, isExpandedMobileMenu ? 0.25 : -0.55, 0]
    : [3, 0.5, 0];
  const menuSpacing = isMobile ? (isExpandedMobileMenu ? 1.85 : 2.0) : 1.5;
  const scale = isMobile
    ? Math.min(
        isExpandedMobileMenu ? 1.0 : 1.05,
        (viewport.width * 0.82) / 6.4,
        (viewport.height * (isExpandedMobileMenu ? 0.74 : 0.72)) /
          (isExpandedMobileMenu ? 8.5 : 7.2)
      )
    : Math.min(1, (viewport.width * 0.88) / 14.2);

  return (
    <group scale={scale} rotation={[-Math.PI / 3.6, 0, 0]}>
      {/* Bouncing "ppl..." text */}
      <BouncingText
        text="ppl..."
        position={titlePosition}
        centered={isMobile}
        amplitude={isMobile ? 0.5 : 0.75}
      />

      {/* Menu options */}
      <group position={menuPosition}>
        {menuOptions.map((option, index) => (
          <MenuItem
            key={option.label}
            label={option.label}
            route={option.route}
            position={[0, -index * menuSpacing, 0]}
            maxHitboxHeight={menuSpacing - 0.12}
            isHovered={hoveredIndex === index}
            onHover={() => setHoveredIndex(index)}
            onUnhover={() => setHoveredIndex(null)}
            onClick={() => navigate(option.route)}
          />
        ))}
      </group>

      <ambientLight intensity={0.22} />
      <directionalLight position={[4, 14, 14]} intensity={2.4} />
      <pointLight position={[-6, 4, 8]} intensity={0.5} />
    </group>
  );
}

function BouncingText({ text, position, centered = false, amplitude = 0.75 }) {
  const groupRef = useRef();
  const letters = useMemo(() => text.split(""), [text]);

  useFrame(({ clock }) => {
    if (groupRef.current) {
      const time = clock.getElapsedTime();
      groupRef.current.children.forEach((child, i) => {
        child.position.y = Math.sin(time * 3 + i * 1) * amplitude;
      });
    }
  });

  const materialProps = useMemo(() => ({
    color: "#ffffff",
    emissive: "#000000",
    emissiveIntensity: 0,
    metalness: 0.15,
    roughness: 0.55,
  }), []);

  const step = 1.08;
  const xOffset = centered
    ? -((letters.length - 1) * step) / 2 - 0.35
    : -(letters.length * 1.2) / 2;

  return (
    <group ref={groupRef} position={position}>
      {letters.map((letter, index) => (
        <Text3D
          key={index}
          font="/emotion-engine.json"
          height={0.55}
          curveSegments={6}
          position={[index * step + xOffset, 0, 0]}
        >
          {letter}
          <meshStandardMaterial {...materialProps} />
        </Text3D>
      ))}
    </group>
  );
}

function MenuItem({
  label,
  position,
  maxHitboxHeight,
  isHovered,
  onHover,
  onUnhover,
  onClick,
}) {
  const meshRef = useRef();
  const [hitbox, setHitbox] = useState(() => [
    Math.max(3.5, label.length * 0.9 + 1.0),
    Math.min(maxHitboxHeight, 1.3),
    1.2,
  ]);

  const handleCentered = useCallback(
    ({ width, height, depth }) => {
      if (!width || !height) return;
      const nextW = width + 1.0;
      const nextH = Math.min(maxHitboxHeight, Math.max(1.2, height + 0.45));
      const nextD = Math.max(1.2, depth + 0.6);
      setHitbox((prev) =>
        Math.abs(prev[0] - nextW) < 0.02 &&
        Math.abs(prev[1] - nextH) < 0.02 &&
        Math.abs(prev[2] - nextD) < 0.02
          ? prev
          : [nextW, nextH, nextD]
      );
    },
    [maxHitboxHeight]
  );

  useEffect(() => {
    if (!isHovered && meshRef.current) {
      meshRef.current.rotation.y = 0;
      meshRef.current.position.z = 0;
    }
  }, [isHovered]);

  useFrame(({ clock }) => {
    if (meshRef.current && isHovered) {
      meshRef.current.rotation.y = Math.sin(clock.getElapsedTime() * 3) * 0.1;
      meshRef.current.position.z = Math.sin(clock.getElapsedTime() * 2) * 0.2;
    }
  });

  const textMaterial = useMemo(
    () => ({
      color: "#ffffff",
      emissive: isHovered ? "#ffffff" : "#000000",
      emissiveIntensity: isHovered ? 0.5 : 0,
      metalness: 0.15,
      roughness: 0.55,
    }),
    [isHovered]
  );

  return (
    <group position={position}>
      {/* Stationary padded hitbox so gaps between letters and hover wobble never drop hover */}
      <mesh
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover();
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onUnhover();
        }}
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
      >
        <boxGeometry args={hitbox} />
        <meshBasicMaterial
          colorWrite={false}
          depthWrite={false}
          transparent
          opacity={0}
        />
      </mesh>

      <Center onCentered={handleCentered}>
        <group ref={meshRef}>
          <Text3D
            font="/emotion-engine.json"
            height={0.55}
            curveSegments={6}
            letterSpacing={0.08}
          >
            {label}
            <meshStandardMaterial {...textMaterial} />
          </Text3D>
        </group>
      </Center>
    </group>
  );
}
