import React, { useEffect, useRef } from "react";
import { Animated, Easing } from "react-native";

interface AnimatedListItemProps {
  index: number;
  delay?: number;
  duration?: number;
  direction?: "up" | "left" | "right";
  children: React.ReactNode;
  style?: any;
}

/**
 * Wrapper that plays a one-shot entrance animation per list item.
 * Uses the `key` from the parent FlatList's renderItem to determine
 * whether to replay: if the parent re-renders the same key, the
 * animation does NOT replay because the component instance survives.
 *
 * For pull-to-refresh where items keep the same keys, animations
 * won't replay. Only new items (new keys) animate in.
 */
export function AnimatedListItem({
  index,
  delay = 60,
  duration = 400,
  direction = "up",
  children,
  style,
}: AnimatedListItemProps) {
  const anim = useRef(new Animated.Value(0)).current;
  const hasPlayed = useRef(false);

  useEffect(() => {
    if (hasPlayed.current) {
      // Already animated — jump to final state instantly
      anim.setValue(1);
      return;
    }

    hasPlayed.current = true;
    Animated.timing(anim, {
      toValue: 1,
      duration,
      delay: index * delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, []);

  const getTransform = () => {
    switch (direction) {
      case "left":
        return [{ translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }];
      case "right":
        return [{ translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) }];
      case "up":
      default:
        return [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }];
    }
  };

  return (
    <Animated.View
      style={[
        { opacity: anim, transform: getTransform() },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}
