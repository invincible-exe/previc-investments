import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  Animated,
  Easing,
  ActivityIndicator,
  type TextInputProps,
  type TouchableOpacityProps,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";

// ─────────────────────────────────────────────
// Neon Glow Button (inspired by uiverse.io glowing buttons)
// ─────────────────────────────────────────────
interface GlowButtonProps extends TouchableOpacityProps {
  title: string;
  icon?: keyof typeof Ionicons.glyphMap;
  variant?: "primary" | "danger" | "success" | "ghost";
  loading?: boolean;
  size?: "sm" | "md" | "lg";
}

export function GlowButton({
  title,
  icon,
  variant = "primary",
  loading = false,
  size = "md",
  disabled,
  ...props
}: GlowButtonProps) {
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const glowAnim = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    if (!disabled && !loading) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, {
            toValue: 1,
            duration: 1500,
            useNativeDriver: true,
          }),
          Animated.timing(glowAnim, {
            toValue: 0.4,
            duration: 1500,
            useNativeDriver: true,
          }),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
  }, [disabled, loading]);

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.95,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 3,
      tension: 40,
      useNativeDriver: true,
    }).start();
  };

  const variants = {
    primary: {
      bg: ["#0ea5e9", "#6366f1"],
      glow: "#0ea5e9",
      text: "text-white",
    },
    danger: {
      bg: ["#ef4444", "#dc2626"],
      glow: "#ef4444",
      text: "text-white",
    },
    success: {
      bg: ["#22c55e", "#16a34a"],
      glow: "#22c55e",
      text: "text-white",
    },
    ghost: {
      bg: ["#1e1e2e", "#1e1e2e"],
      glow: "#6b7280",
      text: "text-gray-400",
    },
  };

  const v = variants[variant];
  const sizes = {
    sm: "py-2.5 px-4",
    md: "py-3.5 px-6",
    lg: "py-4 px-8",
  };

  return (
    <Animated.View
      style={{
        transform: [{ scale: scaleAnim }],
        shadowColor: v.glow,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: disabled ? 0 : 0.6,
        shadowRadius: 12,
        elevation: disabled ? 0 : 8,
      }}
    >
      <TouchableOpacity
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled || loading}
        activeOpacity={0.8}
        {...props}
      >
        <LinearGradient
          colors={disabled ? ["#374151", "#374151"] : (v.bg as any)}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            borderRadius: 16,
            opacity: disabled ? 0.5 : 1,
          }}
        >
          <View
            className={`flex-row items-center justify-center ${sizes[size]}`}
          >
            {loading ? (
              <ActivityIndicator color="white" size="small" />
            ) : (
              <>
                {icon && (
                  <Ionicons
                    name={icon}
                    size={size === "sm" ? 16 : size === "lg" ? 22 : 18}
                    color="white"
                    style={{ marginRight: 8 }}
                  />
                )}
                <Text
                  className={`font-bold ${v.text} ${
                    size === "sm"
                      ? "text-sm"
                      : size === "lg"
                      ? "text-lg"
                      : "text-base"
                  }`}
                >
                  {title}
                </Text>
              </>
            )}
          </View>
        </LinearGradient>
      </TouchableOpacity>
    </Animated.View>
  );
}

// ─────────────────────────────────────────────
// Glassmorphism Card (inspired by uiverse.io glass cards)
// ─────────────────────────────────────────────
interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
  glowColor?: string;
  onPress?: () => void;
}

export function GlassCard({
  children,
  className = "",
  glowColor,
  onPress,
}: GlassCardProps) {
  const shimmerAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (glowColor) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(shimmerAnim, {
            toValue: 1,
            duration: 2000,
            useNativeDriver: true,
          }),
          Animated.timing(shimmerAnim, {
            toValue: 0,
            duration: 2000,
            useNativeDriver: true,
          }),
        ])
      ).start();
    }
  }, [glowColor]);

  const content = (
    <View
      className={`rounded-2xl border border-white/10 ${className}`}
      style={{
        backgroundColor: "rgba(30, 30, 46, 0.8)",
        shadowColor: glowColor || "transparent",
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: glowColor ? 0.3 : 0,
        shadowRadius: 16,
        elevation: glowColor ? 6 : 0,
      }}
    >
      {children}
    </View>
  );

  if (onPress) {
    return <TouchableOpacity onPress={onPress}>{content}</TouchableOpacity>;
  }
  return content;
}

// ─────────────────────────────────────────────
// Neon Input (inspired by uiverse.io glowing inputs)
// ─────────────────────────────────────────────
interface NeonInputProps extends TextInputProps {
  icon?: keyof typeof Ionicons.glyphMap;
  label?: string;
}

export function NeonInput({
  icon,
  label,
  ...props
}: NeonInputProps) {
  const borderAnim = useRef(new Animated.Value(0)).current;

  const handleFocus = () => {
    Animated.timing(borderAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();
  };

  const handleBlur = () => {
    Animated.timing(borderAnim, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start();
  };

  const borderColor = borderAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["rgba(75, 85, 99, 0.3)", "#0ea5e9"],
  });

  return (
    <View className="mb-4">
      {label && (
        <Text className="text-gray-400 text-sm mb-2 ml-1 font-medium">
          {label}
        </Text>
      )}
      <Animated.View
        style={{
          borderWidth: 1.5,
          borderColor,
          borderRadius: 16,
          backgroundColor: "rgba(17, 17, 27, 0.8)",
          shadowColor: "#0ea5e9",
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.15,
          shadowRadius: 8,
        }}
      >
        <View className="flex-row items-center px-4">
          {icon && (
            <Ionicons
              name={icon}
              size={20}
              color="#6b7280"
              style={{ marginRight: 10 }}
            />
          )}
          <TextInput
            className="flex-1 text-white py-4 text-base"
            placeholderTextColor="#4b5563"
            onFocus={handleFocus}
            onBlur={handleBlur}
            {...props}
          />
        </View>
      </Animated.View>
    </View>
  );
}

// ─────────────────────────────────────────────
// Animated Pulse Dot (for status indicators)
// ─────────────────────────────────────────────
interface PulseDotProps {
  color: string;
  size?: number;
}

export function PulseDot({ color, size = 8 }: PulseDotProps) {
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.5,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, []);

  return (
    <View style={{ width: size * 2, height: size * 2, alignItems: "center", justifyContent: "center" }}>
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          transform: [{ scale: pulseAnim }],
          opacity: 0.6,
          position: "absolute",
        }}
      />
      <View
        style={{
          width: size * 0.6,
          height: size * 0.6,
          borderRadius: size * 0.3,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

// ─────────────────────────────────────────────
// Stat Card (for dashboard metrics)
// ─────────────────────────────────────────────
interface StatCardProps {
  icon: keyof typeof Ionicons.glyphMap;
  value: string | number;
  label: string;
  color: string;
  gradient?: string[];
}

export function StatCard({
  icon,
  value,
  label,
  color,
  gradient = ["#1e1e2e", "#11111b"],
}: StatCardProps) {
  const scaleAnim = useRef(new Animated.Value(0.9)).current;

  useEffect(() => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 4,
      tension: 40,
      useNativeDriver: true,
    }).start();
  }, []);

  return (
    <Animated.View style={{ flex: 1, transform: [{ scale: scaleAnim }] }}>
      <LinearGradient
        colors={gradient as any}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          borderRadius: 20,
          padding: 16,
          borderWidth: 1,
          borderColor: `${color}22`,
        }}
      >
        <View
          className="w-10 h-10 rounded-xl items-center justify-center mb-3"
          style={{ backgroundColor: `${color}20` }}
        >
          <Ionicons name={icon} size={20} color={color} />
        </View>
        <Text className="text-white text-2xl font-bold">{value}</Text>
        <Text className="text-gray-500 text-xs mt-1">{label}</Text>
      </LinearGradient>
    </Animated.View>
  );
}

// ─────────────────────────────────────────────
// Floating Orb Background (animated ambient light)
// ─────────────────────────────────────────────
export function FloatingOrbs() {
  const orb1 = useRef(new Animated.Value(0)).current;
  const orb2 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(orb1, {
            toValue: 1,
            duration: 4000,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(orb1, {
            toValue: 0,
            duration: 4000,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(orb2, {
            toValue: 1,
            duration: 5000,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(orb2, {
            toValue: 0,
            duration: 5000,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      ])
    ).start();
  }, []);

  const orb1Y = orb1.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -40],
  });
  const orb2Y = orb2.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 30],
  });

  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        overflow: "hidden",
      }}
      pointerEvents="none"
    >
      <Animated.View
        style={{
          position: "absolute",
          top: "15%",
          left: "10%",
          width: 200,
          height: 200,
          borderRadius: 100,
          backgroundColor: "#0ea5e9",
          opacity: 0.06,
          transform: [{ translateY: orb1Y }],
          filter: "blur(60px)",
        }}
      />
      <Animated.View
        style={{
          position: "absolute",
          bottom: "20%",
          right: "5%",
          width: 180,
          height: 180,
          borderRadius: 90,
          backgroundColor: "#8b5cf6",
          opacity: 0.06,
          transform: [{ translateY: orb2Y }],
          filter: "blur(60px)",
        }}
      />
    </View>
  );
}
