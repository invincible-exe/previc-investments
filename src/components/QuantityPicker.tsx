import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface QuantityPickerProps {
  quantity: number;
  onChange: (q: number) => void;
  min?: number;
  max?: number;
  quickValues?: number[];
}

/**
 * Shared quantity picker with +/- buttons and quick-select presets.
 * Used by ManagerCameraScan and BarcodeScanner.
 */
export function QuantityPicker({
  quantity,
  onChange,
  min = 1,
  max = 999,
  quickValues = [5, 10, 25, 50],
}: QuantityPickerProps) {
  return (
    <View>
      <Text className="text-gray-500 text-xs font-medium mb-3 uppercase tracking-wider">
        How many?
      </Text>
      <View className="flex-row items-center justify-center">
        <TouchableOpacity
          onPress={() => onChange(Math.max(min, quantity - 1))}
          activeOpacity={0.7}
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            backgroundColor: "rgba(239,68,68,0.15)",
            borderWidth: 2,
            borderColor: "rgba(239,68,68,0.3)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="remove" size={22} color="#ef4444" />
        </TouchableOpacity>

        <View
          style={{
            marginHorizontal: 20,
            minWidth: 80,
            alignItems: "center",
          }}
        >
          <Text
            className="text-white font-extrabold"
            style={{ fontSize: 40 }}
          >
            {quantity}
          </Text>
          <Text className="text-gray-500 text-xs">
            {quantity === 1 ? "unit" : "units"}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => onChange(Math.min(max, quantity + 1))}
          activeOpacity={0.7}
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            backgroundColor: "rgba(34,197,94,0.15)",
            borderWidth: 2,
            borderColor: "rgba(34,197,94,0.3)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="add" size={22} color="#22c55e" />
        </TouchableOpacity>
      </View>

      {/* Quick quantity buttons */}
      <View className="flex-row justify-center mt-3 space-x-2">
        {quickValues.map((q) => (
          <TouchableOpacity
            key={q}
            onPress={() => onChange(q)}
            activeOpacity={0.7}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 6,
              borderRadius: 10,
              backgroundColor:
                quantity === q
                  ? "rgba(14,165,233,0.2)"
                  : "rgba(255,255,255,0.05)",
              borderWidth: 1,
              borderColor:
                quantity === q
                  ? "rgba(14,165,233,0.4)"
                  : "rgba(255,255,255,0.08)",
            }}
          >
            <Text
              className="text-sm font-semibold"
              style={{
                color: quantity === q ? "#0ea5e9" : "#6b7280",
              }}
            >
              {q}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
