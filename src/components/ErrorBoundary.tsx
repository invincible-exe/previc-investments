import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Catches JavaScript errors in child components and renders a fallback UI
 * instead of crashing the entire app.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View
          style={{
            flex: 1,
            backgroundColor: "#0c0c14",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 20,
              backgroundColor: "rgba(239,68,68,0.1)",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 20,
            }}
          >
            <Ionicons name="alert-circle" size={36} color="#ef4444" />
          </View>

          <Text
            style={{
              color: "#f1f5f9",
              fontSize: 20,
              fontWeight: "700",
              marginBottom: 8,
              textAlign: "center",
            }}
          >
            Something went wrong
          </Text>

          <Text
            style={{
              color: "#94a3b8",
              fontSize: 14,
              textAlign: "center",
              marginBottom: 24,
              lineHeight: 20,
            }}
          >
            An unexpected error occurred. You can try again or go back.
          </Text>

          {this.state.error && (
            <Text
              style={{
                color: "#6b7280",
                fontSize: 11,
                fontFamily: "monospace",
                textAlign: "center",
                marginBottom: 20,
                paddingHorizontal: 12,
              }}
              numberOfLines={10}
            >
              {this.state.error.message}
              {"\n\n"}
              {this.state.error.stack?.substring(0, 300)}
            </Text>
          )}

          <TouchableOpacity
            onPress={this.handleReset}
            activeOpacity={0.7}
            style={{
              backgroundColor: "rgba(14,165,233,0.15)",
              borderWidth: 2,
              borderColor: "rgba(14,165,233,0.3)",
              borderRadius: 14,
              paddingHorizontal: 24,
              paddingVertical: 12,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <Ionicons name="refresh" size={18} color="#0ea5e9" />
            <Text
              style={{
                color: "#0ea5e9",
                fontSize: 15,
                fontWeight: "600",
                marginLeft: 8,
              }}
            >
              Try Again
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    return this.props.children;
  }
}
