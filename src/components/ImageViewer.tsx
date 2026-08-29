import React, { useRef } from "react";
import {
  View,
  Modal,
  TouchableOpacity,
  Image,
  Dimensions,
  Animated,
  StatusBar,
  Text,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

interface Props {
  visible: boolean;
  imageUri: string | null;
  title?: string;
  onClose: () => void;
}

export function ImageViewer({ visible, imageUri, title, onClose }: Props) {
  const fadeAnim = useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    if (visible) {
      StatusBar.setHidden(true, "fade");
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start();
    } else {
      StatusBar.setHidden(false, "fade");
      fadeAnim.setValue(0);
    }
  }, [visible]);

  const handleClose = () => {
    Animated.timing(fadeAnim, {
      toValue: 0,
      duration: 200,
      useNativeDriver: true,
    }).start(() => onClose());
  };

  if (!imageUri) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.95)",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Animated.View style={{ opacity: fadeAnim, flex: 1, width: "100%" }}>
          {/* Close button */}
          <TouchableOpacity
            onPress={handleClose}
            style={{
              position: "absolute",
              top: 48,
              right: 16,
              zIndex: 10,
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: "rgba(255,255,255,0.15)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="close" size={22} color="white" />
          </TouchableOpacity>

          {/* Title */}
          {title ? (
            <View
              style={{
                position: "absolute",
                top: 48,
                left: 16,
                right: 60,
                zIndex: 10,
              }}
            >
              <Text
                style={{
                  color: "white",
                  fontSize: 16,
                  fontWeight: "600",
                  textTransform: "capitalize",
                }}
                numberOfLines={1}
              >
                {title}
              </Text>
            </View>
          ) : null}

          {/* Image */}
          <Image
            source={{ uri: imageUri }}
            style={{
              width: SCREEN_WIDTH,
              height: SCREEN_HEIGHT * 0.75,
            }}
            resizeMode="contain"
          />
        </Animated.View>
      </View>
    </Modal>
  );
}
