import type { Parent, PhrasingContent } from "mdast";

declare module "micromark-util-types" {
    interface TokenTypeMap {
        callout: "callout";
        calloutPrefix: "calloutPrefix";
        calloutGreaterThanMark: "calloutGreaterThanMark";
        calloutPrefixWhitespace: "calloutPrefixWhitespace";
        calloutType: "calloutType";
        calloutTypeMarkerLeft: "calloutTypeMarkerLeft";
        calloutExclamationMark: "calloutExclamationMark";
        calloutTypeText: "calloutTypeText";
        calloutTypeMarkerRight: "calloutTypeMarkerRight";
        calloutTitle: "calloutTitle";
        calloutTitleChunk: "calloutTitleChunk";
        calloutContent: "calloutContent";

        highlightSequence: "highlightSequence";
        highlightSequenceTemporary: "highlightSequenceTemporary";
        highlight: "highlight";
        highlightText: "highlightText";
    }

    interface CompileData {
        calloutTypeText?: string;
    }

    interface ContainerState {
        calloutOpen?: boolean;
        calloutContentStarted?: boolean;
    }
}

export interface Callout extends Parent {
    type: "callout";
}

export interface CalloutContent extends Parent {
    type: "calloutContent";
}

export interface CalloutTitle extends Parent {
    type: "calloutTitle";
}

export interface Highlight extends Parent {
    type: "highlight";
    children: PhrasingContent[];
}

declare module "mdast-util-from-markdown" {
    interface CompileData {
        calloutTypeText?: string;
    }
}

declare module "mdast-util-to-markdown" {
    interface ConstructNameMap {
        callout: "callout";
        calloutTitle: "calloutTitle";
        calloutContent: "calloutContent";
        highlight: "highlight";
    }
}

declare module "mdast" {
    interface RootContentMap {
        callout: Callout;
        calloutTitle: CalloutTitle;
        calloutContent: CalloutContent;
        highlight: Highlight;
    }

    interface PhrasingContentMap {
        highlight: Highlight;
    }
}
