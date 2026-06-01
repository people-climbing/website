"use client";
import { useEffect, useRef, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

export default function Model({
  model,
  idx,
  gridWidth,
  select,
  setHash,
  toggleOverlay,
  overlayOpen,
  isSelected,
}) {
  const modelRef = useRef();
  const clickedRef = useRef(false);
  const [isHovered, setIsHovered] = useState(false);
  const { scene } = useGLTF(`/models/${model.name}/scene.gltf`);

  useEffect(() => {
    if (!overlayOpen) {
      clickedRef.current = false;
    }
  }, [overlayOpen]);

  // Ensure all meshes in the scene cast/receive shadows
  useMemo(() => {
    scene.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
  }, [scene]);

  // Rotate only while hovered.
  useFrame((_, delta) => {
    if (modelRef.current && isHovered) {
      modelRef.current.rotation.y -= delta * 0.5;
    }
  });

  // Calculate grid position
  const row = Math.floor(idx / gridWidth);
  const col = idx % gridWidth;
  
  // Center the grid: (col - 1) * spacing, (row - 1) * spacing
  const spacing = 5;
  const x = (col - 1) * spacing;
  const z = (row - 1) * spacing;
  
  // Base floor height is -1
  const floorY = -1;
  // Lift the model itself based on its origin (feet vs center)
  const modelY = floorY + (model.relativeOffsetY / 100);

  return (
    <group position={[x, 0, z]}>
      {/* Selection Circle - always exactly on the floor */}
      {isSelected && (
        <mesh 
          position={[0, floorY + 0.01, 0]} 
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <circleGeometry args={[0.6, 64]} />
          <meshStandardMaterial
            color="white"
            emissive="white"
            emissiveIntensity={4}
            transparent
            opacity={0.8}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* Model - positioned with its specific lift */}
      <group position={[0, modelY, 0]} rotation-order="YXZ">
        <group
          scale={model.relativeScale / 100}
          ref={modelRef}
          onPointerOver={(e) => {
            e.stopPropagation();
            setIsHovered(true);
            select(idx);
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            setIsHovered(false);
            if (!clickedRef.current) {
              select(null);
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            clickedRef.current = true;
            select(idx);
            setHash(model.hash);
            toggleOverlay(true);
          }}
        >
          <primitive object={scene} />
        </group>
      </group>
    </group>
  );
}
