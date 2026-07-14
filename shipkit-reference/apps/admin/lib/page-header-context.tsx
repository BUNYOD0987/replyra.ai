"use client";

import React, { createContext, useContext, useState, useCallback, ReactNode } from "react";

interface PageHeaderContextType {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  setPageHeader: (title: string, subtitle?: string, actions?: ReactNode) => void;
}

const PageHeaderContext = createContext<PageHeaderContextType | undefined>(
  undefined
);

export function PageHeaderProvider({ children }: { children: React.ReactNode }) {
  const [title, setTitle] = useState("Dashboard");
  const [subtitle, setSubtitle] = useState<string | undefined>();
  const [actions, setActions] = useState<ReactNode | undefined>();

  const setPageHeader = useCallback((
    newTitle: string,
    newSubtitle?: string,
    newActions?: ReactNode
  ) => {
    setTitle(newTitle);
    setSubtitle(newSubtitle);
    setActions(newActions);
  }, []);

  return (
    <PageHeaderContext.Provider
      value={{ title, subtitle, actions, setPageHeader }}
    >
      {children}
    </PageHeaderContext.Provider>
  );
}

export function usePageHeader() {
  const context = useContext(PageHeaderContext);
  if (!context) {
    throw new Error("usePageHeader must be used within PageHeaderProvider");
  }
  return context;
}
