import { IInputs, IOutputs } from "./generated/ManifestTypes";
import { Countdown, ICountdownProps } from "./Countdown";
import * as React from "react";

export class LeaseCountdown implements ComponentFramework.ReactControl<IInputs, IOutputs> {
    private notifyOutputChanged: () => void;
    private currentValue: Date | null = null;

    constructor() {
        // Empty
    }

    public init(
        context: ComponentFramework.Context<IInputs>,
        notifyOutputChanged: () => void,
        state: ComponentFramework.Dictionary
    ): void {
        this.notifyOutputChanged = notifyOutputChanged;
    }

    public updateView(context: ComponentFramework.Context<IInputs>): React.ReactElement {
        this.currentValue = context.parameters.endDate.raw;

        const props: ICountdownProps = {
            endDate: this.currentValue,
            disabled: context.mode.isControlDisabled,
            onChange: (value: Date | null) => {
                this.currentValue = value;
                this.notifyOutputChanged();
            }
        };

        return React.createElement(Countdown, props);
    }

    public getOutputs(): IOutputs {
        return { endDate: this.currentValue ?? undefined };
    }

    public destroy(): void {
        // Nothing to clean up
    }
}