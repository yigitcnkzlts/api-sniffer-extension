// Kafka Settings Modal - Simple Version
document.addEventListener('DOMContentLoaded', () => {
  const settingsButton = document.getElementById('settingsButton');
  if (!settingsButton) {
    console.error('Settings button not found!');
    return;
  }

  // Create modal HTML with inline styles
  const modalHTML = `
    <div id="kafkaSettingsModal" style="display: none; position: fixed; inset: 0; z-index: 1000; align-items: center; justify-content: center;">
      <div id="kafkaModalOverlay" style="position: absolute; inset: 0; background: rgba(0,0,0,0.4); backdrop-filter: blur(4px);"></div>
      <div style="position: relative; background: white; border-radius: 16px; box-shadow: 0 20px 40px rgba(0,0,0,0.25); width: 420px; max-height: 90vh; overflow-y: auto;">
        <!-- Header -->
        <div style="background: linear-gradient(135deg, #1436ff 0%, #15b7cb 70%, #2ddba3 100%); padding: 16px 20px; display: flex; align-items: center; justify-content: space-between;">
          <h2 style="margin: 0; color: white; font-size: 16px; font-weight: 700;">Settings</h2>
          <button id="closeKafkaModal" style="background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.3); color: white; width: 28px; height: 28px; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center;">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>

        <!-- Body -->
        <div style="padding: 20px;">
          <!-- Kafka Group -->
          <div style="margin-bottom: 24px;">
            <h3 style="margin: 0 0 16px 0; font-size: 14px; font-weight: 700; color: #1a1a1a; border-bottom: 2px solid #1436ff; padding-bottom: 8px;">Kafka</h3>

            <!-- Backend URL -->
            <div style="margin-bottom: 16px;">
              <label style="display: block; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #333;">Backend URL</label>
              <input type="text" id="kafkaBackendUrl" placeholder="http://localhost:3000/kafka/send" style="width: 100%; padding: 10px 12px; font-size: 13px; border: 1px solid #dfe7f4; border-radius: 10px; outline: none;">
            </div>

            <!-- Brokers -->
            <div style="margin-bottom: 16px;">
              <label style="display: block; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #333;">Brokers</label>
              <input type="text" id="kafkaBrokers" placeholder="localhost:9092" style="width: 100%; padding: 10px 12px; font-size: 13px; border: 1px solid #dfe7f4; border-radius: 10px; outline: none;">
              <p style="font-size: 11px; color: #5f6f8a; margin-top: 6px;">Virgülle birden fazla broker girilebilir</p>
            </div>

            <!-- Client ID -->
            <div style="margin-bottom: 16px;">
              <label style="display: block; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #333;">Client ID</label>
              <input type="text" id="kafkaClientId" placeholder="api-fort-producer" style="width: 100%; padding: 10px 12px; font-size: 13px; border: 1px solid #dfe7f4; border-radius: 10px; outline: none;">
            </div>

            <!-- Topic -->
            <div style="margin-bottom: 16px;">
              <label style="display: block; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #333;">Topic</label>
              <input type="text" id="kafkaTopic" placeholder="api-traffic" style="width: 100%; padding: 10px 12px; font-size: 13px; border: 1px solid #dfe7f4; border-radius: 10px; outline: none;">
            </div>

            <!-- Collection ID -->
            <div style="margin-bottom: 0;">
              <label style="display: block; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #333;">Collection ID</label>
              <input type="text" id="kafkaCollectionId" style="width: 100%; padding: 10px 12px; font-size: 13px; border: 1px solid #dfe7f4; border-radius: 10px; outline: none;">
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div style="padding: 16px 20px; background: #f7f9ff; border-top: 1px solid #dfe7f4; display: flex; justify-content: flex-end;">
          <button id="saveKafkaSettings" style="padding: 10px 24px; font-size: 13px; font-weight: 600; color: white; background: linear-gradient(135deg, #1741ff, #0b2dba); border: none; border-radius: 10px; cursor: pointer; box-shadow: 0 6px 12px rgba(11,45,186,0.2);">Save Settings</button>
        </div>
      </div>
    </div>
  `;

  // Insert modal into body
  document.body.insertAdjacentHTML('beforeend', modalHTML);

  const modal = document.getElementById('kafkaSettingsModal');
  const overlay = document.getElementById('kafkaModalOverlay');
  const closeBtn = document.getElementById('closeKafkaModal');
  const saveBtn = document.getElementById('saveKafkaSettings');

  // Open modal
  settingsButton.addEventListener('click', () => {
    modal.style.display = 'flex';
    cleanupOldStorage();
    loadSettings();
  });

  // Close modal
  const closeModal = () => {
    modal.style.display = 'none';
  };

  closeBtn.addEventListener('click', closeModal);
  overlay.addEventListener('click', closeModal);

  // Cleanup old storage format
  function cleanupOldStorage() {
    chrome.storage.local.get(['kafkaSettings'], (result) => {
      if (result.kafkaSettings) {
        console.log('Removing old kafkaSettings format:', result.kafkaSettings);
        chrome.storage.local.remove(['kafkaSettings']);
      }
    });
  }

  // Load settings
  function loadSettings() {
    chrome.storage.local.get(['settings'], (result) => {
      // Yeni format kontrolü: clientId varsa yeni format
      if (result.settings && result.settings.kafka && result.settings.kafka.hasOwnProperty('clientId')) {
        const kafka = result.settings.kafka;
        console.log('Kafka settings loaded:', kafka);

        // Backend URL
        document.getElementById('kafkaBackendUrl').value = kafka.backendUrl || '';

        // Client ID
        document.getElementById('kafkaClientId').value = kafka.clientId || '';

        // Brokers array'ini virgülle ayrılmış string'e çevir
        const brokersValue = Array.isArray(kafka.brokers) ? kafka.brokers.join(', ') : '';
        document.getElementById('kafkaBrokers').value = brokersValue;

        // Topic
        document.getElementById('kafkaTopic').value = kafka.topic || '';

        // Collection ID
        document.getElementById('kafkaCollectionId').value = kafka.collectionId || '';
      } else {
        // Eski format veya hiç ayar yoksa inputları boş bırak
        console.log('No valid settings found, inputs will be empty');
        document.getElementById('kafkaBackendUrl').value = '';
        document.getElementById('kafkaClientId').value = '';
        document.getElementById('kafkaBrokers').value = '';
        document.getElementById('kafkaTopic').value = '';
        document.getElementById('kafkaCollectionId').value = '';
      }
    });
  }

  // Save settings
  function saveSettings() {
    // Input değerlerini al ve temizle
    const backendUrl = document.getElementById('kafkaBackendUrl').value.trim();
    const clientId = document.getElementById('kafkaClientId').value.trim();
    const brokersInput = document.getElementById('kafkaBrokers').value.trim();
    const topic = document.getElementById('kafkaTopic').value.trim();
    const collectionId = document.getElementById('kafkaCollectionId').value.trim();

    // Brokers'ı virgüle göre array'e çevir, trim uygula ve boş değerleri temizle
    const brokers = brokersInput.split(',').map(b => b.trim()).filter(b => b !== '');

    // Validation: Backend URL boş mu?
    if (!backendUrl) {
      showToast('Backend URL field is required');
      return;
    }

    // Validation: Client ID boş mu?
    if (!clientId) {
      showToast('Client ID field is required');
      return;
    }

    // Validation: Brokers boş mu?
    if (brokers.length === 0) {
      showToast('Brokers field is required');
      return;
    }

    // Validation: Topic boş mu?
    if (!topic) {
      showToast('Topic field is required');
      return;
    }

    // Collection ID is optional (can be empty)

    // Chrome storage formatında kaydet
    const dataToSave = {
      settings: {
        kafka: {
          backendUrl: backendUrl,
          clientId: clientId,
          brokers: brokers,
          topic: topic,
          collectionId: collectionId
        }
      }
    };

    // Console'a kaydedilen objeyi yazdır
    console.log('Kafka settings saved:', dataToSave.settings.kafka);

    // Chrome storage'a kaydet
    chrome.storage.local.set(dataToSave, () => {
      showToast('Settings saved successfully');
      closeModal();
    });
  }

  // Toast notification
  function showToast(message) {
    const toast = document.getElementById('toast');
    if (toast) {
      toast.textContent = message;
      toast.classList.add('is-visible');
      setTimeout(() => toast.classList.remove('is-visible'), 1500);
    }
  }

  saveBtn.addEventListener('click', saveSettings);
});
