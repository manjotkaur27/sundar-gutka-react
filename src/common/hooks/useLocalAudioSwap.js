import { useEffect } from "react";
import { useSelector } from "react-redux";
import { useNetwork } from "../context";
import { switchToLocalCopy } from "../localAudioSwap";

/**
 * Moves the track playing onto its file once there is a whole one on disk, so
 * audio that was streaming plays on when the connection goes — in the
 * single-bani player and a pothi alike, on whatever screen the app is.
 *
 * It looks again whenever a download finishes, and the moment the device is
 * disconnected: a copy fetched for seeking is on disk without a download
 * finishing, and the offline guard pauses a stream that is still a stream a
 * few seconds later.
 *
 * Mounted once globally (see GlobalServices in app.js).
 */
const useLocalAudioSwap = () => {
  const downloadRegistry = useSelector((state) => state.downloadRegistry);
  const { isConnected } = useNetwork();
  const disconnected = isConnected === false;

  useEffect(() => {
    switchToLocalCopy().catch(() => {});
  }, [downloadRegistry, disconnected]);
};

export default useLocalAudioSwap;
