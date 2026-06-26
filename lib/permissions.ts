/**
 * Browser permission handling utilities
 */

export interface PermissionStatus {
  camera: PermissionState | 'prompt'
  microphone: PermissionState | 'prompt'
}

export async function checkPermissions(): Promise<PermissionStatus> {
  if (typeof navigator === 'undefined' || !navigator.permissions) {
    return { camera: 'prompt', microphone: 'prompt' }
  }

  try {
    const [cameraStatus, micStatus] = await Promise.all([
      navigator.permissions.query({ name: 'camera' as PermissionName }),
      navigator.permissions.query({ name: 'microphone' as PermissionName }),
    ])

    return {
      camera: cameraStatus.state,
      microphone: micStatus.state,
    }
  } catch (error) {
    console.error('Error checking permissions:', error)
    return { camera: 'prompt', microphone: 'prompt' }
  }
}

export async function checkCameraAvailable(): Promise<boolean> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices.some(device => device.kind === 'videoinput')
  } catch (error) {
    console.error('Error checking camera availability:', error)
    return false
  }
}

export async function checkMicrophoneAvailable(): Promise<boolean> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices.some(device => device.kind === 'audioinput')
  } catch (error) {
    console.error('Error checking microphone availability:', error)
    return false
  }
}

export async function requestCameraPermission(): Promise<boolean> {
  try {
    // First check if camera exists
    const hasCamera = await checkCameraAvailable()
    if (!hasCamera) {
      console.warn('No camera device found')
      return false
    }

    const stream = await navigator.mediaDevices.getUserMedia({ video: true })
    stream.getTracks().forEach(track => track.stop())
    return true
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { name: undefined }
    if (err.name === 'NotFoundError') {
      console.warn('No camera device found')
      return false
    }
    console.error('Camera permission denied:', error)
    return false
  }
}

export async function requestMicrophonePermission(): Promise<boolean> {
  try {
    // First check if microphone exists
    const hasMic = await checkMicrophoneAvailable()
    if (!hasMic) {
      console.warn('No microphone device found')
      return false
    }

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach(track => track.stop())
    return true
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { name: undefined }
    if (err.name === 'NotFoundError') {
      console.warn('No microphone device found')
      return false
    }
    console.error('Microphone permission denied:', error)
    return false
  }
}

export async function requestAllPermissions(): Promise<{ camera: boolean; microphone: boolean }> {
  // Check device availability first
  const [hasCamera, hasMic] = await Promise.all([
    checkCameraAvailable(),
    checkMicrophoneAvailable(),
  ])

  // Try to get both if available, otherwise try individually
  if (hasCamera && hasMic) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      stream.getTracks().forEach(track => track.stop())
      return { camera: true, microphone: true }
    } catch (error: unknown) {
      // If both fail, try individually
      console.warn('Failed to get both devices, trying individually:', error)
    }
  }

  // Request individually based on availability
  const camera = hasCamera ? await requestCameraPermission() : false
  const microphone = hasMic ? await requestMicrophonePermission() : false

  return { camera, microphone }
}

export function getPermissionErrorMessage(error: unknown): string {
  const err = error instanceof Error ? error : { name: undefined, message: 'Unknown error' }
  if (err.name === 'NotAllowedError') {
    return 'Permission denied. Please allow camera and microphone access in your browser settings.'
  }
  if (err.name === 'NotFoundError') {
    return 'Device not found. You can still join with audio only.'
  }
  if (err.name === 'NotReadableError') {
    return 'Camera or microphone is being used by another application. Please close it and try again.'
  }
  return err.message || 'Failed to access camera or microphone'
}

export async function getAvailableDevices(): Promise<{
  hasCamera: boolean
  hasMicrophone: boolean
}> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    return {
      hasCamera: devices.some(device => device.kind === 'videoinput'),
      hasMicrophone: devices.some(device => device.kind === 'audioinput'),
    }
  } catch (error) {
    console.error('Error enumerating devices:', error)
    return { hasCamera: false, hasMicrophone: false }
  }
}
